"""Fetch pinned public assets and prepare the local demo models."""
import hashlib
import io
import os
import subprocess
import tempfile
import zipfile
from pathlib import Path
from urllib.request import urlopen

from huggingface_hub import hf_hub_download, snapshot_download

from prepare_whisper import convert
from train import train

ARTIFACTS = Path(os.environ["MATRI_AI_ARTIFACTS"]).resolve()
WHISPER_REV = "3bcfb09b2e15d89c6aa7600949214c1414461690"
QWEN_REV = "daeb8e2d528a760970442092f6bf1e55c3b659eb"
QWEN_FILE = "Qwen3-1.7B-Q4_K_M.gguf"


def download(url, sha256):
    with urlopen(url, timeout=60) as response:
        contents = response.read(1024 * 1024)
    if hashlib.sha256(contents).hexdigest() != sha256:
        raise RuntimeError(f"Checksum mismatch for {url}")
    return contents


def prepare():
    ARTIFACTS.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=ARTIFACTS, prefix="preparing-") as work_dir:
        work = Path(work_dir)
        whisper = ARTIFACTS / "whisper-large-v3-bn-q5_0.bin"
        if not whisper.exists():
            print("Downloading Mozilla Whisper-BN and preparing the quantized model…", flush=True)
            checkpoint = Path(snapshot_download(
                "mozilla-ai/whisper-large-v3-bn", revision=WHISPER_REV,
                allow_patterns=["config.json", "vocab.json", "*.safetensors", "*.safetensors.index.json"],
            ))
            mel = work / "mel.npz"
            mel.write_bytes(download(
                "https://raw.githubusercontent.com/openai/whisper/v20240930/whisper/assets/mel_filters.npz",
                "7450ae70723a5ef9d341e3cee628c7cb0177f36ce42c44b7ed2bf3325f0f6d4c",
            ))
            fp16 = work / "whisper-f16.bin"
            converted = work / whisper.name
            convert(checkpoint, mel, fp16)
            with (work / "quantize.log").open("wb") as log:
                try:
                    subprocess.run(["whisper-quantize", str(fp16), str(converted), "q5_0"],
                                   stdout=log, stderr=subprocess.STDOUT, check=True)
                except subprocess.CalledProcessError:
                    print((work / "quantize.log").read_text(errors="replace")[-4000:])
                    raise
            converted.replace(whisper)

        qwen = ARTIFACTS / QWEN_FILE
        if not qwen.exists():
            print("Downloading Qwen3 for 12-sign extraction…", flush=True)
            cached = hf_hub_download("ggml-org/Qwen3-1.7B-GGUF", QWEN_FILE, revision=QWEN_REV)
            (work / QWEN_FILE).symlink_to(Path(cached).resolve())
            (work / QWEN_FILE).replace(qwen)

        if not (ARTIFACTS / "risk.ubj").exists() or not (ARTIFACTS / "metrics.json").exists():
            print("Training XGBoost on public UCI risk labels…", flush=True)
            archive = download(
                "https://archive.ics.uci.edu/static/public/863/maternal+health+risk.zip",
                "84f0de0d647bb217ff7224ff265afadf27eb65c5483baaf1cfcc59abadeb75b1",
            )
            csv_path = work / "maternal-risk.csv"
            with zipfile.ZipFile(io.BytesIO(archive)) as bundle:
                csv_path.write_bytes(bundle.read("Maternal Health Risk Data Set.csv"))
            train(csv_path, work)
            for filename in ("metrics.json", "risk.ubj"):
                (work / filename).replace(ARTIFACTS / filename)


if __name__ == "__main__":
    prepare()
