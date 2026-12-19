#!/bin/sh
# Everything the page needs: sky, textures, the JS bundle, the WASM. (gi.bin comes from
# build/gi.sh, which needs the native tools and takes a few minutes.)
set -e
. "$(dirname "$0")/lowpri.sh"
cd "$(dirname "$0")/.."
(cd bake && [ -d node_modules ] || npm ci)
(cd bake && node sky.mjs && node assets.mjs && node web.mjs)
sh build/wasm.sh
