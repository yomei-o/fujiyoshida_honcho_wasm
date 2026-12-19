# 富士吉田 本町通り — WASM software renderer

本町通り in Fujiyoshida at dusk, Mt Fuji at the end of the street: shop rows with awnings
and red paper lanterns, ornamental street lamps, utility poles and their wires. Drawn on the
CPU (C++ → WebAssembly) into a Canvas 2D — no WebGL, no WebGPU. Same engine as
[kamakura_crossing_wasm](https://github.com/yomei-o/kamakura_crossing_wasm).

Live: https://yomei-o.github.io/fujiyoshida_honcho_wasm/  (work in progress)

Scene modules: `scene/street.js`, `scene/shops.js` (generic trade names, not real shops),
`scene/lamps.js`, `scene/fuji.js`. Starts with a narrow (telephoto) view like the photo.

Credits: textures and sky Poly Haven (CC0).
