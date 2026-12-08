#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WORK="$ROOT/.work/ppsspp-wasm"
BUILD="$WORK/build-tizen"
PREFIX="$ROOT/dist/ppsspp-tizen-wasm"

rm -rf "$WORK" "$PREFIX"
mkdir -p "$WORK" "$PREFIX"

git clone --depth 1 --branch wasm --recurse-submodules https://github.com/root-hunter/ppsspp-wasm.git "$WORK/source"
cd "$WORK/source"

# Patch the community browser HTTP adapter for a true single-runtime-thread build.
# Without pthreads every BrowserRequest lifecycle method already runs on the UI thread.
python3 - <<'PY'
from pathlib import Path
p = Path("Common/Net/HTTPRequest.cpp")
text = p.read_text()
text = text.replace("#include <emscripten/threading.h>\n", "")
start = """\t\t// The WLAN worker never yields to a JS event loop. Own XHRs on the
\t\t// browser thread so responses arrive during threaded gameplay too.
\t\tif (!emscripten_is_main_runtime_thread()) {
\t\t\temscripten_sync_run_in_main_runtime_thread(EM_FUNC_SIG_VI, StartOnMain, this);
\t\t\treturn;
\t\t}
"""
join = """\t\tif (!emscripten_is_main_runtime_thread()) {
\t\t\temscripten_sync_run_in_main_runtime_thread(EM_FUNC_SIG_VI, JoinOnMain, this);
\t\t\treturn;
\t\t}
"""
helpers = """\tstatic void StartOnMain(BrowserRequest *request) { request->Start(); }
\tstatic void JoinOnMain(BrowserRequest *request) { request->Join(); }
"""
for label, old in (("Start trampoline", start), ("Join trampoline", join), ("thread callbacks", helpers)):
    if old not in text:
        raise SystemExit("Cannot apply single-thread patch: missing " + label)
    text = text.replace(old, "", 1)
p.write_text(text)
PY


python3 - <<'PY'
from pathlib import Path
p = Path("CMakeLists.txt")
text = p.read_text()
remove = (
    'add_compile_options(-msimd128)',
    'add_compile_options(-pthread)',
    'add_link_options(-msimd128)',
    'add_link_options(-pthread)',
    'add_link_options("-sWASM_BIGINT=1")',
)
for line in remove:
    if line not in text:
        raise SystemExit("Expected upstream compatibility flag not found: " + line)
    text = text.replace(line, "# Disabled for Samsung Tizen 5.5 / Chromium M69: " + line)
text = text.replace(
    'add_link_options("-sPTHREAD_POOL_SIZE=Math.max(4,navigator.hardwareConcurrency||4)")',
    '# Disabled for Samsung Tizen 5.5 / Chromium M69: pthread worker pool'
)
p.write_text(text)
PY

emcmake cmake -S . -B "$BUILD" -G Ninja \
  -DCMAKE_BUILD_TYPE=Release \
  -DCMAKE_INSTALL_PREFIX="$WORK/install" \
  -DUSING_GLES2=ON \
  -DUSING_EGL=OFF \
  -DVULKAN=OFF \
  -DUSE_NO_MMAP=ON \
  -DUSE_FFMPEG=OFF \
  -DUSE_DISCORD=OFF \
  -DUSE_MINIUPNPC=OFF \
  -DUSE_SYSTEM_LIBSDL2=OFF \
  -DUSE_SYSTEM_LIBPNG=OFF \
  -DUSE_SYSTEM_FREETYPE=OFF \
  -DUSE_SYSTEM_LIBZIP=OFF \
  -DWASM_THREADED_ADHOC=OFF \
  -DWASM_ADHOC_TESTS=OFF \
  -DWASM_MAIN_LOOP_FPS=60 \
  -DWASM_INITIAL_MEMORY=268435456 \
  -DWASM_MAXIMUM_MEMORY=1073741824 \
  -DWASM_MAX_PERF=ON \
  -DWASM_ENABLE_LTO=OFF \
  -DWASM_MALLOC=emmalloc

cmake --build "$BUILD" --parallel "$(nproc)"
cmake --install "$BUILD"

# Collect the executable, Emscripten runtime and preloaded assets without assuming the output basename.
find "$BUILD" "$WORK/install" -type f \
  \( -name '*.js' -o -name '*.wasm' -o -name '*.data' -o -name '*.html' -o -name '*.worker.js' \) \
  -size +0c -print0 | while IFS= read -r -d '' file; do
    rel="${file#"$BUILD"/}"
    if [ "$rel" = "$file" ]; then rel="install/${file#"$WORK/install"/}"; fi
    mkdir -p "$PREFIX/$(dirname "$rel")"
    cp "$file" "$PREFIX/$rel"
  done

if ! find "$PREFIX" -type f \( -name '*.js' -o -name '*.wasm' \) | grep -q .; then
  echo "No PPSSPP WebAssembly output found." >&2
  exit 1
fi

cat > "$ROOT/dist/PPSSPP-Tizen-WASM-BUILD-NOTES.txt" <<'EOF'
Experimental PPSSPP WebAssembly build for Samsung Tizen 5.5 / Chromium M69.

Compatibility profile:
- WebAssembly SIMD disabled
- pthreads and pthread worker pool disabled
- WebAssembly BigInt imports disabled
- WebGL 2 / GLES 3 path retained for first-device test
- initial WASM memory: 256 MiB
- maximum WASM memory: 1 GiB
- upstream source: https://github.com/root-hunter/ppsspp-wasm (wasm branch)

This is a build artifact, not yet an integrated Tizen app. The app still needs a tested
Emscripten HTML/JS shell, USB range-to-virtual-filesystem mounting, input adapter,
save-data persistence, and validation on the actual UA32T4310BKXXL TV.
Do not describe it as playable or smooth until real-TV tests pass.
EOF

echo "PPSSPP Tizen WebAssembly build and artifacts completed."
