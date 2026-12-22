// Shared layout of 本町通り, Fujiyoshida, looking south up the street at Mt Fuji.
// Units are metres, +Y is up. The walker looks toward -Z (south, up the gentle grade toward
// Fuji); +X is to the RIGHT (west, where the low winter sun lights Fuji's right flank).
//
//   x = -3.5 .. 3.5   roadway (two lanes, centre line at x = 0)
//   x = ±3.5 .. ±6.5  pavements (red-brown block paving, +0.15)
//   x = ±6.5 ..       shop fronts, 2-3 storeys, with awnings, lanterns and signs
//   z = +40 .. -480   the modelled street (it carries on as a vanishing line beyond)
//   Fuji summit ~15.5 km south, ~2,950 m above the street.
import * as THREE from 'three'

export const ROAD_HALF = 3.5
export const PAVE_W = 3.0
export const FRONT_X = ROAD_HALF + PAVE_W      // building line
export const STREET = { z0: -650, z1: 620 }
export const GRADE = 0.04                       // the street climbs toward Fuji (~4 %, GSI DEM5A)
export const FUJI = { x: -139, z: -15969, h: 3006 }   // real summit (bake/fujidem.mjs), a little left of the street

// Winter evening: the sun low in the west-south-west, a little behind the right-hand shops.
export const SUN_DIR = new THREE.Vector3(0.97, 0.12, 0.12).normalize()
export const SUN_COLOR = new THREE.Color(1.0, 0.74, 0.5)
export const SUN_INTENSITY = 7.5

export function streetY(z) { return -z * GRADE }
// Cross streets (photo: a crossing with a zebra ~170 m ahead, signals far up the street).
// z = centre, w = width of the side street's carriageway.
export const CROSS = [{ z: 495, w: 8 }, { z: 240, w: 7 }, { z: -160, w: 11, signals: true }]
// Spans of the street's length that are not a cross street (for pavements, shop rows, lamps).
export function inCross(z, pad = 0) { return CROSS.some(c => Math.abs(z - c.z) < c.w / 2 + pad) }
export function streetSpans(z0, z1, pad = 0) {
  const cuts = CROSS.map(c => [c.z - c.w / 2 - pad, c.z + c.w / 2 + pad]).sort((a, b) => a[0] - b[0])
  const out = []; let a = z0
  for (const [c0, c1] of cuts) { if (c1 <= a || c0 >= z1) continue; if (c0 > a) out.push([a, c0]); a = Math.max(a, c1) }
  if (a < z1) out.push([a, z1])
  return out
}
export function groundHeight(x, z) {
  return streetY(z) + (Math.abs(x) > ROAD_HALF ? 0.15 : 0)
}
export function walkable(x, z) {
  return z > STREET.z0 + 10 && z < STREET.z1 - 2 && Math.abs(x) < FRONT_X - 0.4
}
export const VIEWS = {
  start: { x: 1.2, z: 590, yaw: -0.0035, pitch: 0.104, hfov: 20.5 },   // the photo's framing in the 16:9 stage: the whole cone with sky above it (16.5° at the photo's 1.4:1)
}
