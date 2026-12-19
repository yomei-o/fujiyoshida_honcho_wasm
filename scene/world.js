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
export const GRADE = 0.022                      // the street climbs toward Fuji
export const FUJI = { x: -279, z: -15967, h: 3006 }   // real summit (bake/fujidem.mjs), a little left of the street

// Winter evening: the sun low in the west-south-west, a little behind the right-hand shops.
export const SUN_DIR = new THREE.Vector3(0.97, 0.06, 0.12).normalize()
export const SUN_COLOR = new THREE.Color(1.0, 0.74, 0.5)
export const SUN_INTENSITY = 7.5

export function streetY(z) { return -z * GRADE }
export function groundHeight(x, z) {
  return streetY(z) + (Math.abs(x) > ROAD_HALF ? 0.15 : 0)
}
export function walkable(x, z) {
  return z > STREET.z0 + 10 && z < STREET.z1 - 2 && Math.abs(x) < FRONT_X - 0.4
}
export const VIEWS = {
  start: { x: 0.3, z: 590, yaw: 0.03, pitch: 0.098, hfov: 20 },
}
