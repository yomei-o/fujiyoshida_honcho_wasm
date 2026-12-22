#!/bin/sh
# Everything the page needs: sky, textures, the JS bundle, the WASM. (gi.bin comes from
# build/gi.sh, which needs the native tools and takes a few minutes.)
set -e
. "$(dirname "$0")/lowpri.sh"
cd "$(dirname "$0")/.."
(cd bake && [ -d node_modules ] || npm ci)
# the dusk sky: sun low in the west (scene/world.js SUN_DIR), graded (EVE)
(cd bake && SUN=0.97,0.12,0.12 EVE=1 node sky.mjs && node assets.mjs && node web.mjs)
# midday (?tod=day): the sun high, nearly straight ahead up the street (photo: the road sunlit end to end)
(cd bake && SUN=-0.2,0.65,-0.73 node sky.mjs atmos ../docs/sky_day.bin)
sh build/wasm.sh
