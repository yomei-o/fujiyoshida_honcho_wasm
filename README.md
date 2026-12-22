# 富士吉田 本町通り — WASM software renderer

本町通り in Fujiyoshida at dusk, Mt Fuji at the end of the street: shop rows with awnings
and red paper lanterns, ornamental street lamps, utility poles and their wires. Drawn on the
CPU (C++ → WebAssembly) into a Canvas 2D — no WebGL, no WebGPU. Same engine as
[kamakura_crossing_wasm](https://github.com/yomei-o/kamakura_crossing_wasm).

Live: https://yomei-o.github.io/fujiyoshida_honcho_wasm/  (work in progress)

Keys: T (or `?tod=day`) switches dusk / midday; G (or the button, `?quality=0`) switches resolution priority (the
default: every device pixel, up to 2x, while standing still; the speed resolution only while walking or
looking around) and speed priority (the resolution steps down to keep a frame near 30 ms). The choice is
kept in localStorage.

Scene modules: `scene/street.js`, `scene/shops.js` (generic trade names, not real shops),
`scene/lamps.js`, `scene/fuji.js`. Starts with a narrow (telephoto) view like the photo.

Credits: textures and sky Poly Haven (CC0). Car: "FREE // Honda E (Detailed Interior) 2021" by Alex Murias (https://sketchfab.com/3d-models/free-honda-e-detailed-interior-2021-814cf3f8cfd64594b1c4f96e873c3cef), CC BY 4.0, simplified (scene/models/honda_e.js). Mt Fuji terrain: 出典 国土地理院 標高タイル (DEM10B, and DEM5A over the upper mountain), https://maps.gsi.go.jp/development/ichiran.html — resampled by `bake/fujidem.mjs` into `scene/models/fuji_dem.js`, `assets/fuji_tex.jpg` and `assets/fuji_cone.jpg`.
