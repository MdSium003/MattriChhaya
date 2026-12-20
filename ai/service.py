"""Local-only inference endpoints for the synthetic showcase."""
import hmac
import json
import os
import shutil
import subprocess
import sys
import tempfile
import wave
from functools import lru_cache
from pathlib import Path
from threading import Lock

from fastapi import FastAPI, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field, model_validator
from starlette.concurrency import run_in_threadpool

from extraction import extract

MODEL_ID = os.getenv("WHISPER_BN_MODEL", "mozilla-ai/whisper-large-v3-bn")
GGML_PATH = os.getenv("WHISPER_BN_GGML")
ARTIFACTS = Path(os.getenv("MATRI_AI_ARTIFACTS", Path(__file__).parent / "artifacts"))
FFMPEG = os.getenv("MATRI_FFMPEG", "ffmpeg")
MAX_AUDIO = 3 * 1024 * 1024
ASR_LOCK = Lock()
app = FastAPI(title="MattriChhaya local demo AI", docs_url=None, redoc_url=None, openapi_url=None)


def demo_request(request):
    # The Vite proxy is same-origin. A cross-origin webpage cannot set this
    # header without a successful preflight (this service enables no CORS).
    key = os.getenv("MATRI_AI_KEY", "").encode()
    given = request.headers.get("X-Mattri-Key", "").encode()
    if request.headers.get("X-Mattri-Demo") != "1" or not key or not hmac.compare_digest(given, key):
        raise HTTPException(403, "Invalid inference credentials")


@lru_cache(maxsize=1)
def load_whisper():
    import torch
    from transformers import AutoModelForSpeechSeq2Seq, AutoProcessor

    torch.set_num_threads(4)
    if torch.cuda.is_available():
        default_device = "cuda"
    elif torch.backends.mps.is_available():
        default_device = "mps"
    else:
        default_device = "cpu"
    device = os.getenv("WHISPER_BN_DEVICE", default_device)
    dtype = torch.float16
    revision = os.getenv("WHISPER_BN_REVISION", "3bcfb09b2e15d89c6aa7600949214c1414461690" if MODEL_ID == "mozilla-ai/whisper-large-v3-bn" else "main")
    processor = AutoProcessor.from_pretrained(MODEL_ID, revision=revision, trust_remote_code=False)
    model = AutoModelForSpeechSeq2Seq.from_pretrained(
        MODEL_ID, revision=revision, dtype=dtype, trust_remote_code=False, use_safetensors=True,
    ).to(device).eval()
    return processor, model


def decode_audio(audio):
    import numpy as np

    try:
        pcm = subprocess.run(
            [FFMPEG, "-nostdin", "-hide_banner", "-loglevel", "error", "-protocol_whitelist", "pipe",
             "-i", "pipe:0", "-vn", "-t", "31", "-ar", "16000", "-ac", "1", "-f", "s16le", "pipe:1"],
            input=audio, capture_output=True, timeout=12, check=True,
        ).stdout
    except FileNotFoundError:
        raise HTTPException(503, "ffmpeg is required") from None
    except (subprocess.CalledProcessError, subprocess.TimeoutExpired):
        raise HTTPException(422, "Audio could not be decoded") from None
    signal = np.frombuffer(pcm, dtype="<i2").astype("float32") / 32768
    if not 8000 <= signal.size <= 480000:
        raise HTTPException(422, "Audio must be between half a second and 30 seconds")
    return signal


def transcribe_ggml(signal):
    import numpy as np

    with tempfile.TemporaryDirectory(prefix="matri-whisper-") as temp:
        sample = Path(temp) / "clip.wav"
        output = Path(temp) / "result"
        with wave.open(str(sample), "wb") as wav:
            wav.setparams((1, 2, 16000, 0, "NONE", "not compressed"))
            wav.writeframes((signal * 32768).astype("<i2").tobytes())
        try:
            subprocess.run(
                ["whisper-cli", "-m", GGML_PATH, "-f", str(sample), "-l", "bn",
                 "-nf", "-bs", "1", "-bo", "1", "-ojf", "-of", str(output)],
                capture_output=True, check=True, timeout=120,
            )
            segments = json.loads(output.with_suffix(".json").read_text(encoding="utf-8"))["transcription"]
        except (OSError, subprocess.SubprocessError, ValueError, KeyError):
            raise HTTPException(503, "Local whisper.cpp inference unavailable") from None

    text = " ".join(segment["text"].strip() for segment in segments).strip()
    probs = [token["p"] for segment in segments for token in segment.get("tokens", [])
             if token.get("id", 50257) < 50257 and "p" in token]
    confidence = float(np.log(np.clip(probs, 1e-8, 1)).mean()) if probs else float("-inf")
    return text, confidence


def transcribe(audio):
    import numpy as np

    signal = decode_audio(audio)
    if np.sqrt(np.mean(signal ** 2)) < 0.003:
        return {"status": "review", "transcript": "", "model": MODEL_ID}
    if not ASR_LOCK.acquire(blocking=False):
        raise HTTPException(503, "Speech model is busy")
    try:
        if GGML_PATH:
            return speech_result(*transcribe_ggml(signal))
        import torch

        processor, model = load_whisper()
        inputs = processor(signal, sampling_rate=16000, return_tensors="pt", return_attention_mask=True)
        with torch.inference_mode():
            output = model.generate(
                input_features=inputs.input_features.to(model.device, dtype=model.dtype),
                attention_mask=inputs.attention_mask.to(model.device),
                language="bn", task="transcribe", do_sample=False,
                max_new_tokens=160, return_dict_in_generate=True, output_scores=True,
            )
            scores = model.compute_transition_scores(output.sequences, output.scores, normalize_logits=True)
        tokens = output.sequences[0, -scores.shape[-1]:] if scores.shape[-1] else output.sequences[0, :0]
        keep = [int(token) not in processor.tokenizer.all_special_ids for token in tokens]
        text = processor.batch_decode(output.sequences, skip_special_tokens=True)[0].strip()
        confidence = float(scores[0, keep].mean().item()) if any(keep) else float("-inf")
        # A heuristic for routing uncertain audio to review. This is not a
        # calibrated probability and never authorizes a clinical alert.
        return speech_result(text, confidence)
    finally:
        ASR_LOCK.release()


def speech_result(text, confidence):
    return {"status": "ok" if text and confidence >= -1.0 else "review",
            "transcript": text[:2000], "model": MODEL_ID}


@app.get("/api/ai/health")
def health():
    return {"speech": shutil.which(FFMPEG) is not None, "risk": (ARTIFACTS / "risk.ubj").is_file()}


@app.post("/api/ai/transcribe")
async def speech(request: Request):
    demo_request(request)
    if not request.headers.get("content-type", "").split(";")[0].startswith("audio/"):
        raise HTTPException(415, "Send an audio recording")
    audio = bytearray()
    async for chunk in request.stream():
        if len(audio) + len(chunk) > MAX_AUDIO:
            raise HTTPException(413, "Recording exceeds 3 MiB")
        audio.extend(chunk)
    return await run_in_threadpool(transcribe, audio)


class Report(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    text: str = Field(min_length=1, max_length=2000)


@app.post("/api/ai/extract")
def candidates(request: Request, report: Report):
    demo_request(request)
    try:
        return {"status": "ok", "signs": extract(report.text)}
    except (OSError, ValueError, KeyError, IndexError, TypeError):
        return {"status": "unavailable", "signs": []}


class Vitals(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    age: int = Field(ge=12, le=55)
    systolic: int = Field(ge=60, le=260)
    diastolic: int = Field(ge=30, le=180)

    @model_validator(mode="after")
    def bp_order(self):
        if self.diastolic >= self.systolic:
            raise ValueError("Diastolic must be below systolic")
        return self


@app.post("/api/ai/risk")
def risk(request: Request, vitals: Vitals):
    demo_request(request)
    path = ARTIFACTS / "risk.ubj"
    if not path.is_file():
        raise HTTPException(503, "Train the risk model before requesting a prediction")
    # Native Torch and XGBoost wheels may ship incompatible OpenMP runtimes.
    # Keep XGBoost in its own process so the two libraries cannot collide.
    try:
        output = subprocess.run(
            [sys.executable, str(Path(__file__).with_name("risk_infer.py")), str(path)],
            input=vitals.model_dump_json(), text=True, capture_output=True, timeout=8, check=True,
        )
        return json.loads(output.stdout)
    except (OSError, subprocess.SubprocessError, ValueError):
        raise HTTPException(503, "Risk inference unavailable") from None
