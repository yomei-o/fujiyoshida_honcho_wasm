// Material factory shared by every module.
//
// Build meshes with plain MeshStandardMaterial / MeshPhysicalMaterial from here. After the
// scene is assembled, lighting.js patches every material once: it swaps the diffuse
// IBL term for the baked GI probe volume, adds world-space weathering and the sea-haze fog.
//
// Weathering is requested per material through userData.weather, all values 0..1:
//   rust    orange-brown rust blooms in world-space noise (steel near the sea)
//   salt    whitish salt bloom / chalking (sea-facing paint, galvanised steel)
//   grime   dark grime collecting low on the object and in noise patches
//   moss    green-black moss near the ground on vertical faces (concrete, stone)
//   streaks vertical rain streaks running down from the top (concrete walls)
//   wear    lighter abraded patches (asphalt wheel paths, painted lines)
// Leave userData.weather undefined for things that should stay clean (glass, lamps).

import * as THREE from 'three'

const loader = new THREE.TextureLoader()
const cache = new Map()

function tex(path, srgb) {
  const key = path + (srgb ? ':s' : ':l')
  if (cache.has(key)) return cache.get(key)
  const t = loader.load(path)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.anisotropy = 8
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  cache.set(key, t)
  return t
}

// Poly Haven CC0 sets in assets/tex: asphalt_02, gravel_stones, rusty_metal_04, concrete_moss,
// concrete_wall_008, stone_wall, rock_wall_02, concrete_floor_worn_001.
// `repeat` is how many metres one texture tile covers when the geometry uses metre UVs
// (see uvMetres below), so 2 means the texture repeats every 2 m.
export function surface(name, opts = {}) {
  const tile = opts.tile ?? 2
  // WASM port: the software renderer lights per vertex and samples albedo only, so only the
  // diffuse map is loaded (the three.js version also loads nor / rough / ao).
  const maps = ['diff'].map(k => {
    const t = tex(`assets/tex/${name}_${k}.jpg`, k === 'diff').clone()
    t.needsUpdate = true
    t.repeat.set(1 / tile, 1 / tile)
    return t
  })
  const m = new THREE.MeshStandardMaterial({
    map: maps[0],
    color: opts.color ?? 0xffffff, roughness: opts.roughness ?? 1, metalness: opts.metalness ?? 0,
    normalScale: new THREE.Vector2(opts.normal ?? 1, opts.normal ?? 1), aoMapIntensity: 0.8,
  })
  m.userData.weather = opts.weather ?? {}
  m.name = opts.name ?? name
  return m
}

export function paint(color, opts = {}) {
  const m = new THREE.MeshStandardMaterial({
    color, roughness: opts.rough ?? 0.55, metalness: opts.metal ?? 0,
    emissive: opts.emissive ?? 0x000000, emissiveIntensity: opts.emissiveIntensity ?? 1,
    side: opts.side ?? THREE.FrontSide,
  })
  m.userData.weather = opts.weather
  m.name = opts.name ?? 'paint'
  return m
}

// Common finishes. Each call returns a fresh material so callers may tweak it.
// Wires and cables: the renderer keeps them at least about a pixel wide (they would break up
// into dots far away otherwise, like the contact wire over the track).
const wire = m => { m.userData.wire = true; return m }

export const M = {
  // Galvanised steel poles, guard rails, fence pipes.
  galvanised: () => paint(0xa9adaf, { rough: 0.42, metal: 0.85, weather: { salt: 0.6, rust: 0.25, grime: 0.3 }, name: 'galvanised' }),
  rail: () => paint(0x8c8580, { rough: 0.25, metal: 1.0, weather: { rust: 0.35, grime: 0.2 }, name: 'rail' }),
  railSide: () => surface('rusty_metal_04', { tile: 1.5, color: 0x9a7a66, weather: { grime: 0.4 }, name: 'railSide' }),
  rustySteel: () => surface('rusty_metal_04', { tile: 1.2, weather: { grime: 0.3 }, name: 'rustySteel' }),
  concrete: () => surface('concrete_wall_008', { tile: 2.5, weather: { streaks: 0.7, moss: 0.4, grime: 0.4, salt: 0.2 }, name: 'concrete' }),
  concreteMoss: () => surface('concrete_moss', { tile: 2.0, weather: { streaks: 0.4, grime: 0.3 }, name: 'concreteMoss' }),
  kerb: () => surface('concrete_floor_worn_001', { tile: 1.5, color: 0xd8d4cc, weather: { grime: 0.5, moss: 0.2 }, name: 'kerb' }),
  stoneWall: () => surface('stone_wall', { tile: 2.2, weather: { moss: 0.7, streaks: 0.5, grime: 0.4 }, name: 'stoneWall' }),
  rock: () => surface('rock_wall_02', { tile: 3, weather: { moss: 0.3 }, name: 'rock' }),
  // the photo's road reads a mid, slightly warm grey: brighten the dark scan (colour above 1, the
  // exporter takes linear floats), less than before (it read near white in the midday sun); the
  // dusk sky gives it its blue
  asphalt: () => { const m = surface('asphalt_02', { tile: 3, roughness: 0.85, weather: { wear: 0.6, grime: 0.3 }, name: 'asphalt' }); m.color.setRGB(0.5, 0.48, 0.45); return m },   // (photo: a mid grey in sun, ~120-135 sRGB, darker than the shade fronts read) roughness 0.85: only a faint sheen of the sky at grazing angles
  ballast: () => surface('gravel_stones', { tile: 1.6, color: 0xb0a89e, normal: 1.4, weather: { grime: 0.3, rust: 0.15 }, name: 'ballast' }),
  // Painted metal (warning posts, gate arms, sign backs). Pass the colour.
  paintedMetal: (c, rough = 0.45) => paint(c, { rough, metal: 0.0, weather: { salt: 0.45, rust: 0.18, grime: 0.25 }, name: 'paintedMetal' }),
  plastic: (c, rough = 0.5) => paint(c, { rough, weather: { salt: 0.2, grime: 0.2 }, name: 'plastic' }),
  rubber: () => paint(0x1a1a1a, { rough: 0.9, name: 'rubber' }),
  wood: () => paint(0x6d5843, { rough: 0.85, weather: { grime: 0.4, moss: 0.2 }, name: 'wood' }),
  glass: () => new THREE.MeshPhysicalMaterial({ color: 0x223038, roughness: 0.04, metalness: 0, transmission: 0, transparent: true, opacity: 0.55, envMapIntensity: 1.2 }),
  mirror: () => paint(0xe8ecef, { rough: 0.03, metal: 1.0, name: 'mirror' }),
  // Emissive lamp lens. intensity is in the scene's HDR units (sun-lit white is ~6-8).
  lamp: (c, intensity = 30) => {
    const m = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: c, emissiveIntensity: intensity, roughness: 0.2 })
    m.name = 'lamp'
    return m
  },
  cable: () => wire(paint(0x161616, { rough: 0.6, name: 'cable' })),
  copper: () => wire(paint(0x6f5a3a, { rough: 0.35, metal: 1.0, weather: { salt: 0.3 }, name: 'copper' })),
  foliage: (c = 0x3f5a2a) => { const m = paint(c, { rough: 0.8, side: THREE.DoubleSide, name: 'foliage' }); m.userData.foliage = true; return m },
}

// Give a BufferGeometry planar UVs in metres from world-ish axes, so surface() tiles correctly.
// axes: 'xz' (ground), 'xy' (walls facing Z), 'zy' (walls facing X), or 'box' (choose per face normal).
export function uvMetres(geo, axes = 'box') {
  const pos = geo.attributes.position
  geo.computeVertexNormals()
  const nor = geo.attributes.normal
  const uv = new Float32Array(pos.count * 2)
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i)
    let a = axes
    if (a === 'box') {
      const nx = Math.abs(nor.getX(i)), ny = Math.abs(nor.getY(i)), nz = Math.abs(nor.getZ(i))
      a = ny >= nx && ny >= nz ? 'xz' : nx >= nz ? 'zy' : 'xy'
    }
    if (a === 'xz') { uv[i * 2] = x; uv[i * 2 + 1] = z }
    else if (a === 'xy') { uv[i * 2] = x; uv[i * 2 + 1] = y }
    else { uv[i * 2] = z; uv[i * 2 + 1] = y }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  return geo
}

// Canvas texture helper for signs and markings (drawn once at startup).
export function canvasTexture(w, h, draw, srgb = true) {
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  draw(c.getContext('2d'), w, h)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  t.anisotropy = 8
  return t
}
