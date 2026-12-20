#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
root="$PWD"

usage() {
  echo "Usage: bash setup-ai-demo.sh [--setup-only]"
  echo "Prepare and run the local AI demo. Ctrl+C stops its services."
}
setup_only=false
case "${1:-}" in
  '') ;;
  --setup-only) setup_only=true ;;
  -h|--help) usage; exit 0 ;;
  *) usage >&2; exit 2 ;;
esac
if (( $# > 1 )); then usage >&2; exit 2; fi

require() {
  command -v "$1" >/dev/null || { echo "Install $1 and run this command again." >&2; exit 1; }
}

platform="$(uname -s)"
case "$platform" in
  Darwin|Linux) ;;
  *) echo "Use macOS or a 64-bit Linux environment (WSL2 on Windows)." >&2; exit 1 ;;
esac
require node
require npm
require curl
node -e 'const [a,b]=process.versions.node.split(".").map(Number); if (a<22||(a===22&&b<18)) { console.error("Install Node.js 22.18 or newer."); process.exit(1) }'

export MATRI_AI_ARTIFACTS="${MATRI_AI_ARTIFACTS:-$root/ai/artifacts}"
mkdir -p "$MATRI_AI_ARTIFACTS"
MATRI_AI_ARTIFACTS="$(cd "$MATRI_AI_ARTIFACTS" && pwd)"
export HF_HOME="${HF_HOME:-$MATRI_AI_ARTIFACTS/huggingface}"
runtime="$MATRI_AI_ARTIFACTS/runtime"
mkdir -p "$runtime/bin"
export PATH="$runtime/bin:$PATH"

has_tools() {
  command -v llama-server >/dev/null &&
    command -v whisper-cli >/dev/null &&
    command -v whisper-quantize >/dev/null
}

if [[ "$platform" == Darwin ]] && command -v brew >/dev/null; then
  packages=()
  command -v llama-server >/dev/null || packages+=(llama.cpp)
  if ! command -v whisper-cli >/dev/null || ! command -v whisper-quantize >/dev/null; then
    packages+=(whisper.cpp)
  fi
  brew list --versions libomp >/dev/null 2>&1 || packages+=(libomp)
  if (( ${#packages[@]} )); then brew install "${packages[@]}"; fi
elif ! has_tools; then
  require git
  require cmake
  require c++
  build_tool() {
    local project="$1" tag="$2" checkout="$runtime/$1"
    shift 2
    if [[ ! -d "$checkout/.git" ]]; then
      git clone --depth 1 --branch "$tag" "https://github.com/ggml-org/$project.git" "$checkout"
    fi
    cmake -S "$checkout" -B "$checkout/build" -DCMAKE_BUILD_TYPE=Release \
      -DBUILD_SHARED_LIBS=OFF -DLLAMA_CURL=OFF
    cmake --build "$checkout/build" --config Release --parallel 2 --target "$@"
    for executable in "$@"; do
      cp "$checkout/build/bin/$executable" "$runtime/bin/$executable"
    done
  }

  command -v llama-server >/dev/null || build_tool llama.cpp v1.2.0 llama-server
  if ! command -v whisper-cli >/dev/null || ! command -v whisper-quantize >/dev/null; then
    build_tool whisper.cpp v1.9.6 whisper-cli whisper-quantize
  fi
fi
has_tools || { echo "The llama.cpp and whisper.cpp executables are required." >&2; exit 1; }

python="$runtime/venv/bin/python"
if [[ ! -x "$python" ]]; then
  if command -v uv >/dev/null; then
    uv venv --python 3.12 "$runtime/venv"
  else
    require python3.12
    python3.12 -m venv "$runtime/venv"
  fi
fi
requirements="$root/ai/requirements-demo.txt"
if [[ ! -f "$runtime/requirements.installed" ]] || ! cmp -s "$requirements" "$runtime/requirements.installed"; then
  if command -v uv >/dev/null; then
    uv pip install --python "$python" -r "$requirements"
  else
    "$python" -m pip install -r "$requirements"
  fi
  cp "$requirements" "$runtime/requirements.installed"
fi

"$python" -c 'import xgboost, imageio_ffmpeg' || {
  echo "Check the XGBoost native runtime. On macOS install libomp." >&2
  exit 1
}
export MATRI_FFMPEG="$("$python" -c 'from imageio_ffmpeg import get_ffmpeg_exe; print(get_ffmpeg_exe())')"
"$python" ai/setup_assets.py

lock="$root/web/package-lock.json"
if [[ ! -x web/node_modules/.bin/vite ]] || ! cmp -s "$lock" "$runtime/package-lock.installed"; then
  npm --prefix web ci
  cp "$lock" "$runtime/package-lock.installed"
fi

if "$setup_only"; then
  echo "AI demo is ready. Run: bash setup-ai-demo.sh"
  exit 0
fi

export MATRI_AI_PORT="${MATRI_AI_PORT:-8010}"
export MATRI_LLM_PORT="${MATRI_LLM_PORT:-8011}"
web_port="${MATRI_WEB_PORT:-5173}"

# Check before launching so existing services and databases stay untouched.
"$python" - "$MATRI_AI_PORT" "$MATRI_LLM_PORT" "$web_port" <<'PY'
import socket
import sys

sockets = []
try:
    for value in sys.argv[1:]:
        sock = socket.socket()
        sockets.append(sock)
        try:
            port = int(value)
            if not 1024 <= port <= 65535:
                raise ValueError
            sock.bind(("127.0.0.1", port))
        except (ValueError, OSError):
            sys.exit(f"Port {value} is invalid or in use. Set MATRI_AI_PORT, MATRI_LLM_PORT, or MATRI_WEB_PORT.")
finally:
    for sock in sockets:
        sock.close()
PY

# The launcher always uses the synthetic browser-only workspace.
export VITE_LOCAL_AI=1 VITE_SUPABASE_URL='' VITE_SUPABASE_ANON_KEY=''
export WHISPER_BN_GGML="$MATRI_AI_ARTIFACTS/whisper-large-v3-bn-q5_0.bin"
export MATRI_AI_KEY="${MATRI_AI_KEY:-$("$python" -c 'from secrets import token_urlsafe; print(token_urlsafe(32))')}"
export MATRI_LLM_KEY="$("$python" -c 'from secrets import token_urlsafe; print(token_urlsafe(32))')"

pids=()
cleanup() {
  if (( ${#pids[@]} )); then
    kill "${pids[@]}" 2>/dev/null || true
    wait "${pids[@]}" 2>/dev/null || true
  fi
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

wait_ready() {
  local url="$1" pid="$2" logfile="$3"
  for (( attempt=0; attempt<120; attempt++ )); do
    if curl -fsS --max-time 2 "$url" >/dev/null 2>&1; then return; fi
    if ! kill -0 "$pid" 2>/dev/null; then break; fi
    sleep 1
  done
  echo "Service startup failed. See $logfile." >&2
  tail -30 "$logfile" >&2
  exit 1
}

llama-server --model "$MATRI_AI_ARTIFACTS/Qwen3-1.7B-Q4_K_M.gguf" \
  --host 127.0.0.1 --port "$MATRI_LLM_PORT" --ctx-size 4096 --parallel 1 \
  --reasoning off --api-key "$MATRI_LLM_KEY" >"$runtime/qwen.log" 2>&1 &
pids+=("$!")
wait_ready "http://127.0.0.1:$MATRI_LLM_PORT/health" "$!" "$runtime/qwen.log"

"$python" -m uvicorn service:app --app-dir "$root/ai" --host 127.0.0.1 \
  --port "$MATRI_AI_PORT" >"$runtime/api.log" 2>&1 &
pids+=("$!")
wait_ready "http://127.0.0.1:$MATRI_AI_PORT/api/ai/health" "$!" "$runtime/api.log"

(
  cd "$root/web"
  exec ./node_modules/.bin/vite --host 127.0.0.1 --port "$web_port" --strictPort --bypass-lock
) >"$runtime/web.log" 2>&1 &
pids+=("$!")
wait_ready "http://127.0.0.1:$web_port/api/ai/health" "$!" "$runtime/web.log"

echo "Full AI demo: http://127.0.0.1:$web_port/patient/login"
echo "Clinic dashboard: http://127.0.0.1:$web_port/clinic"
echo "Use fictional reports in the same browser. Ctrl+C stops all three services."

while true; do
  for pid in "${pids[@]}"; do
    if ! kill -0 "$pid" 2>/dev/null; then
      echo "A demo service stopped. Check the logs in $runtime." >&2
      exit 1
    fi
  done
  sleep 1
done
