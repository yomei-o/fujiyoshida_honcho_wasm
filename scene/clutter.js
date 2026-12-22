// What a real shopping street has standing about on its pavements: drinks vending machines
// (lit at dusk), bicycles parked against the shopfronts, A-frame boards, traffic cones,
// potted plants and crates, manhole covers and patched asphalt on the road. Densest near the
// start view, thinning out up the street. Generic goods and words only, no brands.
import * as THREE from 'three'
import { paint, canvasTexture } from './materials.js'
import { ROAD_HALF, FRONT_X, STREET, streetY, inCross } from './world.js'

let seed = 977
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
const pick = a => a[Math.floor(rnd() * a.length)]

// Vending machine front: a lit display of small bottles and cans in rows with price tags and
// buttons, a dark coin panel and the take-out slot below.
function vendingTexture(body) {
  return canvasTexture(128, 256, (c, w, h) => {
    c.fillStyle = body; c.fillRect(0, 0, w, h)
    c.fillStyle = '#f4f6f8'; c.fillRect(8, 10, w - 16, 150)
    const cols = ['#d23a2a', '#2a6fd2', '#f0c020', '#2a9a4a', '#f4f4f0', '#8a4a2a', '#e86a1a', '#3a3a3a', '#c8d8e8']
    for (let r = 0; r < 4; r++) for (let k = 0; k < 6; k++) {
      const x = 12 + k * 17.5, y = 16 + r * 36
      c.fillStyle = pick(cols); c.fillRect(x, y, 12, 24)
      c.fillStyle = 'rgba(255,255,255,.35)'; c.fillRect(x + 2, y + 2, 3, 18)
      c.fillStyle = '#1a1a1a'; c.fillRect(x + 1, y + 27, 10, 3)
      c.fillStyle = '#e0302a'; c.fillRect(x + 4, y + 27, 3, 3)
    }
    c.fillStyle = '#2a2c30'; c.fillRect(w - 40, 168, 30, 46)
    c.fillStyle = '#9aa0a6'; c.fillRect(w - 34, 174, 8, 14)
    c.fillStyle = '#16181a'; c.fillRect(14, 216, w - 60, 26)
    c.fillStyle = 'rgba(0,0,0,.25)'; c.fillRect(0, h - 10, w, 10)
  })
}
function vendingMachine(group, x, z, side, m) {
  const y0 = streetY(z) + 0.15
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.72, 1.83, 1.0), m.vmBody[m.vi % m.vmBody.length])
  body.position.set(x, y0 + 0.915, z); group.add(body)
  // the face toward the road, a little proud of the body
  const face = new THREE.Mesh(new THREE.PlaneGeometry(0.96, 1.76), m.vmFace[m.vi % m.vmFace.length])
  face.position.set(x - side * 0.365, y0 + 0.92, z); face.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2
  group.add(face)
  m.vi++
  // the recycling bin beside it
  const bin = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.75, 12), m.binBody)
  bin.position.set(x - side * 0.05, y0 + 0.375, z + 0.75); group.add(bin)
  const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.08, 12), m.binLid)
  lid.position.set(x - side * 0.05, y0 + 0.79, z + 0.75); group.add(lid)
}
function bicycle(group, x, z, side, m) {
  const y0 = streetY(z) + 0.15
  const g = new THREE.Group()
  const R = 0.33, frame = pick(m.frames)
  for (const dz of [-0.52, 0.52]) {
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(R, 0.022, 6, 24), m.tyre)
    wheel.rotation.y = Math.PI / 2; wheel.position.set(0, R, dz); g.add(wheel)
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.08, 6), m.steel)
    hub.rotation.z = Math.PI / 2; hub.position.set(0, R, dz); g.add(hub)
  }
  const tube = (a, b, r = 0.016, mat = frame) => {
    const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b)
    const t = new THREE.Mesh(new THREE.CylinderGeometry(r, r, va.distanceTo(vb), 6), mat)
    t.position.copy(va).add(vb).multiplyScalar(0.5)
    t.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), vb.clone().sub(va).normalize()); g.add(t)
  }
  // a step-through city bike (mamachari): low down-tube, basket at the front, rack behind
  const bb = [0, 0.3, 0.0], seat = [0, 0.82, -0.18], head = [0, 0.8, 0.38]
  tube([0, R, -0.52], bb); tube(bb, [0, 0.42, 0.34]); tube([0, 0.42, 0.34], head); tube(bb, seat)
  tube([0, R, -0.52], [0, 0.72, -0.16]); tube(head, [0, R, 0.52])
  tube([-0.25, 0.98, 0.33], [0.25, 0.98, 0.33], 0.013, m.steel)
  tube(head, [0, 0.98, 0.33], 0.016, m.steel)
  const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 0.25), m.tyre); saddle.position.set(0, 0.86, -0.2); g.add(saddle)
  const basket = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.24, 0.28), m.basket); basket.position.set(0, 0.86, 0.58); g.add(basket)
  const rack = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.02, 0.36), m.steel); rack.position.set(0, 0.72, -0.42); g.add(rack)
  // parked at a slant to the shopfront, front wheel toward it
  g.rotation.y = side * (Math.PI / 2 - 0.35 + rnd() * 0.25) + (side > 0 ? 0 : Math.PI)
  g.rotation.z = (rnd() - 0.5) * 0.12
  g.position.set(x, y0, z); group.add(g)
}
function aBoard(group, x, z, side, m) {
  const y0 = streetY(z) + 0.15
  const tex = pick(m.boards)
  for (const s of [-1, 1]) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.9, 0.55), tex)
    b.position.set(x + s * 0.17, y0 + 0.44, z); b.rotation.z = -s * 0.2; group.add(b)
  }
}
function cone(group, x, z, m) {
  const y0 = streetY(z) + 0.15
  const c = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.68, 14, 1, true), m.cone)
  c.position.set(x, y0 + 0.38, z); group.add(c)
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.05, 0.38), m.coneBase)
  base.position.set(x, y0 + 0.025, z); group.add(base)
}
function potPlant(group, x, z, m) {
  const y0 = streetY(z) + 0.15, s = 0.7 + rnd() * 0.6
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.2 * s, 0.15 * s, 0.32 * s, 10), pick(m.pots))
  pot.position.set(x, y0 + 0.16 * s, z); group.add(pot)
  for (let k = 0; k < 4; k++) {
    const l = new THREE.Mesh(new THREE.IcosahedronGeometry((0.12 + rnd() * 0.1) * s, 0), m.leaves)
    l.position.set(x + (rnd() - 0.5) * 0.2 * s, y0 + (0.38 + rnd() * 0.3) * s, z + (rnd() - 0.5) * 0.2 * s); group.add(l)
  }
}
function crates(group, x, z, m) {
  const y0 = streetY(z) + 0.15, n = 1 + Math.floor(rnd() * 3)
  for (let k = 0; k < n; k++) {
    const c = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.3, 0.33), pick(m.crates))
    c.position.set(x, y0 + 0.15 + k * 0.3, z); c.rotation.y = (rnd() - 0.5) * 0.3; group.add(c)
  }
}
function boardTexture(bg, fg, lines) {
  return canvasTexture(64, 104, (c, w, h) => {
    c.fillStyle = '#3a3430'; c.fillRect(0, 0, w, h)
    c.fillStyle = bg; c.fillRect(4, 4, w - 8, h - 8)
    c.fillStyle = fg; c.textAlign = 'center'; c.textBaseline = 'middle'
    lines.forEach((t, i) => { c.font = `bold ${i ? 11 : 15}px sans-serif`; c.fillText(t, w / 2, 20 + i * 20) })
  })
}
export function buildClutter() {
  const group = new THREE.Group()
  group.name = 'clutter'
  const crateTex = col => canvasTexture(32, 32, (c, w, h) => {
    c.fillStyle = col; c.fillRect(0, 0, w, h); c.fillStyle = 'rgba(0,0,0,.45)'
    for (let y = 6; y < h - 4; y += 8) for (let x = 4; x < w - 4; x += 8) c.fillRect(x, y, 5, 4)
  })
  const vmCols = ['#e8e8e6', '#c8282a', '#1f5fae', '#f2f2ee', '#2e7a3e']
  const m = {
    vi: 0,
    vmBody: vmCols.map(c => paint(new THREE.Color(c).getHex(), { rough: 0.4, name: 'vendingBody', weather: { grime: 0.4 } })),
    vmFace: vmCols.map(c => {
      const t = vendingTexture(c)
      return new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.55, roughness: 0.3, name: 'vendingFace' })
    }),
    binBody: paint(0x2f6a9a, { rough: 0.5, name: 'recycleBin' }), binLid: paint(0xd8d8d0, { rough: 0.5, name: 'recycleLid' }),
    tyre: paint(0x161616, { rough: 0.8, name: 'tyre' }),
    steel: paint(0x8a8e90, { rough: 0.45, metal: 0.6, name: 'bikeSteel', weather: { rust: 0.3, grime: 0.3 } }),
    frames: [0x2a2a2c, 0x6a6e72, 0x7a1e1e, 0x1e3a5a, 0xd8d4c8, 0x3a4a2a].map(c => paint(c, { rough: 0.5, name: 'bikeFrame', weather: { grime: 0.3 } })),
    basket: new THREE.MeshStandardMaterial({ color: 0x6a6e70, roughness: 0.5, metalness: 0.5, name: 'basket' }),
    cone: new THREE.MeshStandardMaterial({ map: canvasTexture(16, 64, (c, w, h) => {
      c.fillStyle = '#e8501a'; c.fillRect(0, 0, w, h); c.fillStyle = '#e8e8e2'; c.fillRect(0, 14, w, 8); c.fillRect(0, 30, w, 8)
    }), roughness: 0.6, side: THREE.DoubleSide, name: 'cone' }),
    coneBase: paint(0x1e1e1e, { rough: 0.8, name: 'coneBase' }),
    pots: [paint(0x8a4a2a, { rough: 0.8, name: 'pot' }), paint(0x3a3a38, { rough: 0.7, name: 'pot' }), paint(0xd0ccc0, { rough: 0.7, name: 'pot' })],
    leaves: new THREE.MeshStandardMaterial({ color: 0x2f5226, roughness: 0.85, name: 'leaves' }),
    crates: ['#c8b41a', '#2a6aa8', '#b8382a'].map(c => new THREE.MeshStandardMaterial({ map: crateTex(c), roughness: 0.6, name: 'crate' })),
    boards: [['#f2eee2', '#1a1a1a', ['営業中', '本日', 'おすすめ']], ['#1e3a2a', '#f2eee2', ['ランチ', '定食', 'やってます']],
      ['#f4f0e0', '#a0201a', ['セール', '全品', '割引']], ['#2a2a2a', '#f0e8c8', ['喫茶', 'コーヒー', 'ケーキ']]]
      .map(([b, f, l]) => new THREE.MeshStandardMaterial({ map: boardTexture(b, f, l), roughness: 0.7, name: 'aBoard' })),
  }
  for (const side of [-1, 1]) {
    for (let z = STREET.z1 - 8; z > 120; ) {
      const near = z > 380
      z -= near ? 3 + rnd() * 6 : 8 + rnd() * 16
      if (inCross(z, 3)) continue
      const xs = side * (FRONT_X - 0.45), r = rnd()
      if (r < 0.05) vendingMachine(group, side * (FRONT_X - 0.55), z, side, m), z -= 1.5
      else if (r < 0.32) { const n = 1 + Math.floor(rnd() * 3); for (let k = 0; k < n; k++) bicycle(group, side * (FRONT_X - 0.75), z - k * 0.62, side, m); z -= n * 0.62 }
      else if (r < 0.44) aBoard(group, side * (FRONT_X - 1.2), z, side, m)
      else if (r < 0.62) potPlant(group, xs, z, m)
      else if (r < 0.7) crates(group, xs, z, m)
      else if (r < 0.715) cone(group, side * (ROAD_HALF + 0.35), z, m)
    }
  }
  // road: patched trench lines and manhole covers in the lanes
  const patch = new THREE.MeshStandardMaterial({ color: 0x5a5a5c, roughness: 0.95, name: 'asphaltPatch', transparent: true, opacity: 0.3, depthWrite: false })
  patch.userData.marking = true
  const cover = new THREE.MeshStandardMaterial({ map: canvasTexture(64, 64, (c, w, h) => {
    c.fillStyle = '#4a4a48'; c.beginPath(); c.arc(32, 32, 31, 0, Math.PI * 2); c.fill()
    c.strokeStyle = '#2e2e2c'; c.lineWidth = 2
    for (let r = 8; r < 30; r += 6) { c.beginPath(); c.arc(32, 32, r, 0, Math.PI * 2); c.stroke() }
    for (let a = 0; a < 8; a++) { c.beginPath(); c.moveTo(32, 32); c.lineTo(32 + Math.cos(a * Math.PI / 4) * 30, 32 + Math.sin(a * Math.PI / 4) * 30); c.stroke() }
  }), transparent: true, alphaTest: 0.5, roughness: 0.5, metalness: 0.5, name: 'manhole' })
  cover.userData.marking = true
  const flat = (x, z, w, d, mat, dy) => {
    const g = new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2)
    const p = g.attributes.position
    for (let i = 0; i < p.count; i++) { const zz = p.getZ(i) + z; p.setXYZ(i, p.getX(i) + x, streetY(zz) + dy, zz) }
    group.add(new THREE.Mesh(g, mat))
  }
  for (let z = STREET.z1 - 10; z > -200; z -= 25 + rnd() * 40) {
    if (inCross(z, 2)) continue
    flat((rnd() < 0.5 ? -1 : 1) * (0.8 + rnd() * 1.4), z, 0.62, 0.62, cover, 0.014)
    if (rnd() < 0.5) flat((rnd() - 0.5) * 4, z - 8, 0.4 + rnd() * 1.2, 1.5 + rnd() * 6, patch, 0.008)
  }
  return group
}
