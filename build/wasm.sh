#!/bin/sh
# docs/kc.{js,wasm} (one thread) and docs/kc_mt.{js,wasm} (threads). EMSDK=<emsdk dir> to override.
set -e
. "$(dirname "$0")/lowpri.sh"
cd "$(dirname "$0")/.."
if [ -z "$EMSDK" ]; then for d in "$HOME/.local/opt/emsdk" /c/prog/emsdk/emsdk; do [ -d "$d/upstream" ] && EMSDK="$d" && break; done; fi
EMDIR="$EMSDK/upstream/emscripten"
EXE=""; [ -x "$EMDIR/em++.exe" ] && EXE=".exe"
COMMON="src/scene.cpp src/render.cpp src/app.cpp -Isrc -O3 -msimd128 -ffast-math -std=c++17
  -s MODULARIZE=1 -s EXPORT_NAME=createKC -s ENVIRONMENT=web,worker,node
  -s ALLOW_MEMORY_GROWTH=1 -s MAXIMUM_MEMORY=4GB -s INITIAL_MEMORY=256MB -s STACK_SIZE=2MB
  -s EXPORTED_FUNCTIONS=_malloc,_free
  -s EXPORTED_RUNTIME_METHODS=ccall,HEAPU8,HEAPF32,wasmMemory"
"$EMDIR/em++$EXE" $COMMON -o docs/kc.js
"$EMDIR/em++$EXE" $COMMON -pthread -s PTHREAD_POOL_SIZE='Math.min(8,navigator.hardwareConcurrency||4)' \
  -Wno-pthreads-mem-growth -o docs/kc_mt.js
echo "built docs/kc{,_mt}.{js,wasm}"
