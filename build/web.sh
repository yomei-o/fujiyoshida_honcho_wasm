#!/bin/sh
# Everything the page needs: sky, textures, the JS bundle, the WASM. (gi.bin comes from
# build/gi.sh, which needs the native tools and takes a few minutes.)
set -e
. "$(dirname "$0")/lowpri.sh"
cd "$(dirname "$0")/.."
(cd bake && [ -d node_modules ] || npm ci)
# the dusk sky: sun low in the west (scene/world.js SUN_DIR), graded (EVE)
(cd bake && SUN=0.97,0.16,0.1 EVE=1 EVE_GAIN=0.15 EVE_SUN=0.12 node sky.mjs && node assets.mjs && node web.mjs)
# midday (?tod=day): the sun high on the left and a little behind (photo: left fronts in shade, the right-hand arcade and the road sunlit);
# a clear winter sky, no clouds (photo: only a faint haze low round the mountain)
(cd bake && SUN=-0.42,0.8,0.12 CLOUDS=0 SUN_GAIN=0.6 node sky.mjs atmos ../docs/sky_day.bin)
sh build/wasm.sh
