# Local AI demo

The browser sends demo audio to a loopback FastAPI service through Vite. FFmpeg decodes it to mono 16 kHz PCM. Mozilla’s Bangla-fine-tuned Whisper runs locally. Unsupported or uncertain speech goes to the staff inbox for review with the recording when it can be saved.

An optional local Qwen model proposes evidence spans in a JSON schema restricted to the same 12 symptom codes as the web app. The service checks that every quotation actually occurs in the report. The web app independently checks wording, context and negation before running the clinical alert rules. Language model candidates without corroboration appear in the inbox for staff review. Neither the language model nor XGBoost can set alert severity.

## One-command setup

From the repo root:

```sh
bash setup-ai-demo.sh
```

Use Node.js 22.18+ and either [uv](https://docs.astral.sh/uv/getting-started/installation/) or Python 3.12. The launcher supports macOS and 64-bit Linux (including WSL2). On macOS, have Homebrew available to install missing native tools. On Linux, have Git, CMake and a C++ compiler installed if the llama.cpp and whisper.cpp executables are missing. Linux builds those tools locally when needed.

The first run needs several GB of downloads and about 15 GB of free disk space for caches and conversion. Later runs reuse the prepared files. No Kaggle, Supabase or model-provider credential is needed for the synthetic demo. The app prints the patient and clinic URLs once ready. Use Ctrl+C to stop all three services.

Use `bash setup-ai-demo.sh --setup-only` to prepare everything without starting the services. Override occupied ports with `MATRI_WEB_PORT`, `MATRI_AI_PORT` and `MATRI_LLM_PORT`. Model files and logs stay under ignored `ai/artifacts/` by default.

## Manual setup

Use Python 3.12, Node 22.18+, FFmpeg and Vite. On macOS, XGBoost requires the OpenMP runtime (`brew install libomp`). Keep both inference services bound to localhost. Enable this build only with fictional reports and demo recordings.

From the competition checkout:

```sh
python3.12 -m venv ai/.venv
ai/.venv/bin/python -m pip install -r ai/requirements.txt
curl -fsSL 'https://archive.ics.uci.edu/static/public/863/maternal+health+risk.zip' -o /tmp/mattri-risk.zip
unzip -p /tmp/mattri-risk.zip > /tmp/mattri-risk.csv
ai/.venv/bin/python ai/train.py /tmp/mattri-risk.csv
ai/.venv/bin/hf download mozilla-ai/whisper-large-v3-bn \
  --revision 3bcfb09b2e15d89c6aa7600949214c1414461690 \
  --include '*.json' '*.safetensors' 'merges.txt'
```

The default Whisper checkpoint requires several GB of disk and memory. `WHISPER_BN_MODEL` and `WHISPER_BN_REVISION` let a local operator select another compatible Bengali Whisper checkpoint or snapshot. The service loads Whisper on its first audio request. It selects CUDA, Apple Metal, or CPU in that order. Set `WHISPER_BN_DEVICE` to override it. Warm the model before the demo by submitting a short sample. CPU-only inference can take several minutes on a laptop. The PyTorch and XGBoost workers are isolated to avoid loading two OpenMP runtimes in one process.

Set `MATRI_AI_KEY` to a long random value in both the FastAPI and Vite terminals. The launcher generates one automatically. Health is public, and inference requires the key.

Set the same locally chosen `MATRI_LLM_KEY` in both terminals, then start llama.cpp in a separate terminal to enable the language-model stage:

```sh
llama-server -hf ggml-org/Qwen3-1.7B-GGUF:Q4_K_M \
  --host 127.0.0.1 --port 8011 --ctx-size 4096 --parallel 1 --reasoning off \
  --api-key "$MATRI_LLM_KEY"
```

Start FastAPI from `ai/`:

```sh
PYTORCH_ENABLE_MPS_FALLBACK=1 .venv/bin/python -m uvicorn service:app --host 127.0.0.1 --port 8010
```

For an 8 GB laptop, convert and quantize the same Mozilla checkpoint using [whisper.cpp’s Hugging Face converter](https://github.com/ggml-org/whisper.cpp/blob/master/models/convert-h5-to-ggml.py) and `whisper-quantize INPUT.bin OUTPUT.bin q5_0`. Start FastAPI with `WHISPER_BN_GGML` pointing to the converted model and `whisper-cli` on PATH. The default Transformers runtime remains available.

Start the web app from `web/`. Leave Supabase unset for the connected mother-to-clinic showcase:

```sh
npm ci
VITE_LOCAL_AI=1 npm run dev -- --host 127.0.0.1
```

For a local production build, use `VITE_LOCAL_AI=1 npm run build` and `npm run preview -- --host 127.0.0.1`. The standalone static site has no AI processing service unless an operator supplies the same-origin proxy and inference runtime.

## Connect a laptop via Cloudflare

Start the laptop demo with a locally generated `MATRI_AI_KEY` saved outside Git, then point a Quick Tunnel at its reported AI port for testing:

```sh
cloudflared tunnel --url http://127.0.0.1:8010
```

Check the printed URL at `/api/ai/health`. A POST to inference without the key must return 403. Keep the laptop awake while using the tunnel. Configure a named tunnel on a hostname in your Cloudflare account for a stable URL.

On Vercel, set the project root to `web/` and configure server-only `AI_SERVER_URL` and `AI_SERVER_KEY` (the same value as `MATRI_AI_KEY`). Set `VITE_LOCAL_AI=1` and redeploy. The Vercel function enforces a 3 MiB audio limit and forwards the key server-side. Use a protected deployment for synthetic demos if it is reachable from the public internet.

## Reproduce the voice demo

1. Open `/patient/login` and select **Open demo**. Record or upload a synthetic Bangla voice clip. The microphone is limited to about 29 seconds. Uploads must be half a second to 30 seconds and no larger than 3 MiB.
2. Try **আমার রক্তপাত হচ্ছে।** The transcript should lead to the bleeding rule and a red dashboard alert. On another tab in the same browser, open `/clinic` and use fictional staff credentials. Open **Messages** to see the auditionable clip, model transcript and rule evidence.
3. Try **আমার রক্তপাত হচ্ছে না।** A report containing only that negated sign should produce no bleeding alert. A silent or undecodable clip should reach manual review.
4. Open a sample mother’s clinic profile. The risk card displays the XGBoost model score and signed TreeSHAP effects for the latest complete BP reading and age. Clinical rule results remain the source of alert priority.

## Training and validation

The public [UCI Maternal Health Risk dataset](https://archive.ics.uci.edu/dataset/863/maternal+health+risk) contains cross-sectional readings and recorded risk labels. The trainer predicts the recorded high-risk label versus medium/low using age, systolic BP and diastolic BP, the three fields available at enrolment. It rejects invalid readings, discards contradictory feature profiles, deduplicates before the split, and writes the dataset hash, holdout confusion counts and model to `artifacts/`. Exact TreeSHAP contributions are computed by XGBoost and checked against the model’s raw margin during training.

In the reproducible holdout run, 25 contradictory profiles were excluded. The model classified 25 of 31 held-out profiles correctly and identified 6 of 10 high-risk labels. The data cannot validate a longitudinal model, a patient-level split, or clinical performance. The existing rule-based BP trend remains in the app. The trained model has no authority over alert severity, clinician follow-up or treatment. Do not use the showcase for patient care.

The browser smoke test used synthetic Bangla recordings on an 8 GB Apple M2. The positive recording produced one bleeding alert, the negated recording produced none, and the silent clip was queued for review. The test also checked the TreeSHAP explanation on the clinic profile. The negated transcript contained a spelling error but retained the negation. The smoke test used audio upload. Actual telephony delivery and clinical performance remain unverified.

## Attribution

- Ahmed, M. (2020). [Maternal Health Risk](https://doi.org/10.24432/C5DP5D), UCI Machine Learning Repository, CC BY 4.0. We use three features and deduplicate by feature profile.

- [Mozilla.ai Whisper Large V3 Bangla](https://huggingface.co/mozilla-ai/whisper-large-v3-bn), Transformers and PyTorch for local speech recognition.
- [Qwen3 1.7B](https://huggingface.co/ggml-org/Qwen3-1.7B-GGUF) and [llama.cpp](https://github.com/ggml-org/llama.cpp) for constrained symptom candidates.
- [XGBoost](https://xgboost.readthedocs.io/en/stable/prediction.html) for training and exact TreeSHAP contributions.
- FastAPI and FFmpeg for the local service and audio decoding. The automated launcher uses FFmpeg from imageio-ffmpeg and whisper.cpp for the quantized model. Apple’s Piya voice was used for synthetic audio during smoke testing.
