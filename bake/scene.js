// Build 本町通り with the scene modules of the three.js version (scene/), with no
// renderer at all: the result is plain three.js meshes, canvases and images. The same code
// runs in the page (feeding the WASM renderer) and in Node (baking the GI volume).
import * as THREE from 'three'
import { buildStreet } from '../scene/street.js'
import { buildShops } from '../scene/shops.js'
import { buildLamps } from '../scene/lamps.js'
import { buildClutter } from '../scene/clutter.js'
import { buildFuji } from '../scene/fuji.js'
import { buildCars } from '../scene/cars.js'

export const REST_T = 0

// Canvas noise in a few texture painters uses Math.random: make it repeatable so the page and
// the bake see the same textures.
function seedRandom(seed) {
  let s = seed >>> 0
  Math.random = () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// Every texture used by a material has its image (polled: the loading manager's onLoad can
// fire between batches of loads).
async function texturesLoaded(scene) {
  const pending = () => {
    let n = 0
    scene.traverse(o => {
      const m = o.material
      if (!m || Array.isArray(m)) return
      for (const k of ['map', 'emissiveMap', 'alphaMap']) if (m[k] && !(m[k].image?.width > 0)) n++
    })
    return n
  }
  const t0 = Date.now()
  while (pending() > 0) {
    if (Date.now() - t0 > 30000) throw Error('textures did not load: ' + pending())
    await new Promise(r => setTimeout(r, 30))
  }
}

export async function buildWorld(step = () => {}) {
  seedRandom(20261219)
  const scene = new THREE.Scene()
  const world = new THREE.Group()
  world.name = 'world'
  scene.add(world)
  world.add(buildStreet())
  await step('street')
  world.add(buildShops())
  await step('shops')
  world.add(buildLamps())
  await step('lamps')
  world.add(buildClutter())
  await step('clutter')
  world.add(buildFuji())
  await step('fuji')
  const cars = buildCars(world, REST_T)
  await step('cars')
  await texturesLoaded(scene)
  await step('textures')
  const animate = t => { cars.update(t); scene.updateMatrixWorld(true) }
  animate(REST_T)
  return { scene, animate }
}
