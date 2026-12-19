// Cars driving along 本町通り (two lanes, on the left): one detailed model in several colours;
// update(t) moves them round a loop along the street.
import * as THREE from 'three'
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js'
import { PARTS, DATA } from './models/honda_e.js'
import { STREET, streetY } from './world.js'
import { paint } from './materials.js'

let decoded = null
function carParts() {
  if (decoded) return decoded
  const bin = typeof atob === 'function' ? Uint8Array.from(atob(DATA), c => c.charCodeAt(0)) : null
  decoded = {}
  for (const [name, po, nv, io, ni] of PARTS) {
    const q = new Int16Array(bin.buffer, po, nv * 3), ix = new Uint16Array(bin.buffer, io, ni)
    const pos = new Float32Array(nv * 3)
    for (let i = 0; i < nv * 3; i++) pos[i] = q[i] / 1000
    let g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(ix), 1))
    g = toCreasedNormals(g, name === 'paint' || name === 'glass' ? 0.6 : 0.5)
    decoded[name] = g
  }
  return decoded
}

export function buildCars(world, restT = -1) {
  const tp = (c, o, rough = 0.03) => new THREE.MeshPhysicalMaterial({ color: c, roughness: rough, metalness: 0, transparent: true, opacity: o, side: THREE.DoubleSide, depthWrite: false })
  const mats = {
    black: paint(0x0c0c0d, { rough: 0.3, name: 'carBlack' }),
    rubber: paint(0x0a0a0a, { rough: 0.75, name: 'carRubber' }),
    tyre: paint(0x1b1b1b, { rough: 0.92, name: 'tyre' }),
    rim: paint(0x3a3d40, { rough: 0.35, metal: 0.6, name: 'wheelRim' }),
    glass: tp(0x0a0f12, 0.82),
    lampGlass: tp(0xdfe6ea, 0.22, 0.02),
    chrome: paint(0xcfd3d6, { rough: 0.1, metal: 1, name: 'carChrome' }),
    lampWhite: paint(0xdde2e6, { rough: 0.25, metal: 0.3, name: 'carLamp' }),
    lampBack: paint(0x2a2a2b, { rough: 0.3, name: 'carLampBack' }),
    tailRed: paint(0x8e1210, { rough: 0.15, name: 'carTail' }),
    plate: paint(0xe9e7dd, { rough: 0.45, name: 'plate' }),
  }
  mats.glass.name = 'carGlass'; mats.lampGlass.name = 'carLampGlass'
  const cabin = paint(0x101010, { rough: 0.9, name: 'carInterior' })
  const bodies = {}
  const bodyMat = c => bodies[c] ?? (bodies[c] = paint(c, { rough: 0.2, metal: 0.1, weather: { grime: 0.1 }, name: 'carPaint' }))
  const parts = carParts()
  const box = new THREE.Box3().setFromBufferAttribute(parts.paint.attributes.position)

  // Per lane a fixed speed and uneven gaps along a loop over the street; behind the walker
  // (past z = HIDE) a car drops out of sight under the road and comes round again far ahead.
  const Z0 = STREET.z0 + 10, LOOP = 1400, HIDE = 600
  const lanes = [
    { x: -1.75, dir: -1, v: 9, cars: [[120, 0xe9e8e3], [610, 0x1b1c1e], [1000, 0xa8acb0]] },   // away from the walker
    { x: 1.75, dir: 1, v: 8.5, cars: [[380, 0xb3161b], [840, 0xe9e8e3], [1220, 0x2b3a55]] },    // toward the walker
  ]
  const root = new THREE.Group()
  root.name = 'cars'
  const movers = []
  for (const lane of lanes) for (const [s0, colour] of lane.cars) {
    const g = new THREE.Group()
    g.name = 'car'
    const piece = (geo, mat) => {
      const mesh = new THREE.Mesh(geo, mat)
      mesh.castShadow = mesh.receiveShadow = true
      mesh.userData.dynamic = true
      mesh.name = 'car:' + mat.name
      g.add(mesh)
    }
    for (const [name, geo] of Object.entries(parts)) piece(geo, name === 'paint' ? bodyMat(colour) : mats[name])
    const sz = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3())
    piece(new THREE.BoxGeometry(sz.x * 0.4, 0.46, sz.z * 0.56).translate(c.x + 0.1, 0.96, c.z), cabin)
    // the model's nose points along -X: turn it down the street (-Z) or up it (+Z)
    g.rotation.y = lane.dir < 0 ? -Math.PI / 2 : Math.PI / 2
    g.position.x = lane.x
    root.add(g)
    movers.push({ g, s0, lane })
  }
  world.add(root)
  function place(g, z) {
    g.position.z = z
    g.position.y = z > HIDE ? -50 : streetY(z)
  }
  function update(t) {
    // rest pose (the one the vertex light is computed in): near the start, in the GI volume
    if (t === restT) { movers.forEach(({ g }, i) => place(g, 300 - i * 23)); return }
    for (const { g, s0, lane } of movers) {
      const s = ((s0 + lane.v * t) % LOOP + LOOP) % LOOP
      place(g, lane.dir < 0 ? HIDE + 20 - s : Z0 + s)
    }
  }
  update(0)
  return { group: root, update }
}
