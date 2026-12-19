// Roadway, pavements, kerbs and markings of 本町通り.
import * as THREE from 'three'
import { M, surface, paint, uvMetres, canvasTexture } from './materials.js'
import { ROAD_HALF, PAVE_W, FRONT_X, STREET, streetY } from './world.js'

function strip(x0, x1, z0, z1, dy, mat, segZ = 60) {
  const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0, 1, segZ).rotateX(-Math.PI / 2)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) + (x0 + x1) / 2, z = p.getZ(i) + (z0 + z1) / 2
    p.setXYZ(i, x, streetY(z) + dy, z)
  }
  uvMetres(g, 'xz')
  const m = new THREE.Mesh(g, mat)
  m.receiveShadow = true
  return m
}
function kerb(x, z0, z1, mat) {
  const L = z1 - z0, g = new THREE.BoxGeometry(0.15, 0.2, L, 1, 1, 60)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i) + (z0 + z1) / 2
    p.setXYZ(i, p.getX(i) + x, p.getY(i) + streetY(z) + 0.06, z)
  }
  uvMetres(g)
  return new THREE.Mesh(g, mat)
}
// Paving: red-brown concrete blocks in a running bond, some faded and patched.
function pavingMaterial() {
  const t = canvasTexture(512, 512, (c, w, h) => {
    c.fillStyle = '#7a5a56'; c.fillRect(0, 0, w, h)
    const bw = 64, bh = 32
    for (let y = 0; y < h; y += bh) for (let x = -bw; x < w; x += bw) {
      const ox = (y / bh) % 2 ? bw / 2 : 0
      const v = 0.82 + Math.random() * 0.3
      c.fillStyle = `rgb(${140 * v | 0},${108 * v | 0},${106 * v | 0})`
      c.fillRect(x + ox + 1, y + 1, bw - 2, bh - 2)
    }
    for (let i = 0; i < 2500; i++) { c.fillStyle = `rgba(0,0,0,${Math.random() * 0.08})`; c.fillRect(Math.random() * w, Math.random() * h, 2, 2) }
  })
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(1 / 4, 1 / 4)
  const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 })
  m.userData.weather = { grime: 0.5, wear: 0.3 }
  m.name = 'paving'
  return m
}
function markingMaterial(draw, w, h) {
  const t = canvasTexture(w, h, draw)
  const m = new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.7, depthWrite: false })
  m.userData.marking = true
  m.name = 'marking'
  return m
}
function decal(x, z, w, d, mat, ry = 0) {
  const g = new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2).rotateY(ry)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) { const zz = p.getZ(i) + z; p.setXYZ(i, p.getX(i) + x, streetY(zz) + 0.012, zz) }
  return new THREE.Mesh(g, mat)
}
function markings(group) {
  const white = '#e9e6dc'
  // centre line: white dashes 5 m on, 5 m off
  const dash = markingMaterial((c, w, h) => { c.fillStyle = white; c.fillRect(0, 0, w, h) }, 8, 64)
  for (let z = STREET.z1 - 4; z > STREET.z0; z -= 10) group.add(decal(0, z - 2.5, 0.15, 5, dash))
  // edge lines
  const edge = markingMaterial((c, w, h) => { c.fillStyle = white; c.fillRect(0, 0, w, h) }, 8, 64)
  for (const s of [-1, 1]) group.add(decal(s * (ROAD_HALF - 0.25), (STREET.z0 + STREET.z1) / 2, 0.15, STREET.z1 - STREET.z0, edge))
  // the crosswalk-ahead diamond (◇) and a zebra crossing further up
  const diamond = markingMaterial((c, w, h) => {
    c.strokeStyle = white; c.lineWidth = 14
    c.beginPath(); c.moveTo(w / 2, 8); c.lineTo(w - 8, h / 2); c.lineTo(w / 2, h - 8); c.lineTo(8, h / 2); c.closePath(); c.stroke()
  }, 128, 512)
  for (const z of [6, -38]) group.add(decal(-1.75, z, 1.6, 5.5, diamond), decal(1.75, z, 1.6, 5.5, diamond))
  const zebra = markingMaterial((c, w, h) => { c.fillStyle = white; c.fillRect(0, 0, w, h) }, 8, 8)
  for (let x = -ROAD_HALF + 0.5; x < ROAD_HALF - 0.3; x += 0.9) group.add(decal(x + 0.22, -62, 0.45, 4, zebra))
  // stop lines
  for (const z of [-59.2]) group.add(decal(1.75, z, 3.2, 0.4, zebra))
}
export function buildStreet() {
  const group = new THREE.Group()
  group.name = 'street'
  const asphalt = M.asphalt()
  group.add(strip(-ROAD_HALF, ROAD_HALF, STREET.z0, STREET.z1, 0, asphalt, 120))
  const pave = pavingMaterial()
  for (const s of [-1, 1]) {
    const [a, b] = s < 0 ? [-FRONT_X, -ROAD_HALF] : [ROAD_HALF, FRONT_X]
    group.add(strip(a, b, STREET.z0, STREET.z1, 0.15, pave, 120))
    group.add(kerb(s * (ROAD_HALF + 0.07), STREET.z0, STREET.z1, M.kerb()))
  }
  markings(group)
  // beyond the modelled street: the road carrying on up toward the mountain
  group.add(strip(-ROAD_HALF - 3, ROAD_HALF + 3, -2600, STREET.z0, -0.02, asphalt, 40))
  return group
}
