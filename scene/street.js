// Roadway, pavements, kerbs and markings of 本町通り.
import * as THREE from 'three'
import { M, surface, paint, uvMetres, canvasTexture } from './materials.js'
import { ROAD_HALF, PAVE_W, FRONT_X, STREET, streetY, CROSS, streetSpans } from './world.js'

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
    c.fillStyle = '#8a6a5e'; c.fillRect(0, 0, w, h)
    const bw = 64, bh = 32
    for (let y = 0; y < h; y += bh) for (let x = -bw; x < w; x += bw) {
      const ox = (y / bh) % 2 ? bw / 2 : 0
      const v = 0.82 + Math.random() * 0.3
      c.fillStyle = `rgb(${158 * v | 0},${126 * v | 0},${114 * v | 0})`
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
  // worn paint (photo): rubbed thin where the tyres run, chipped, a little dirty
  const t = canvasTexture(w, h, (c, W, H) => {
    draw(c, W, H)
    c.globalCompositeOperation = 'destination-out'
    for (let i = 0; i < W * H / 40; i++) { c.fillStyle = `rgba(0,0,0,${Math.random() * 0.6})`; c.fillRect(Math.random() * W, Math.random() * H, 1 + Math.random() * 3, 1 + Math.random() * 3) }
    c.fillStyle = 'rgba(0,0,0,.18)'; c.fillRect(0, 0, W, H)
    c.globalCompositeOperation = 'source-over'
  })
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
  // no centre line on this narrow street (photo); edge lines, broken at the cross streets
  const edge = markingMaterial((c, w, h) => { c.fillStyle = white; c.fillRect(0, 0, w, h) }, 8, 64)
  for (const [a, b] of streetSpans(STREET.z0, STREET.z1, 1))
    for (const s of [-1, 1]) group.add(decal(s * (ROAD_HALF - 0.25), (a + b) / 2, 0.15, b - a, edge))
  // the crosswalk-ahead diamond (◇) and a zebra crossing further up
  const diamond = markingMaterial((c, w, h) => {
    c.strokeStyle = white; c.lineWidth = 14
    c.beginPath(); c.moveTo(w / 2, 8); c.lineTo(w - 8, h / 2); c.lineTo(w / 2, h - 8); c.lineTo(8, h / 2); c.closePath(); c.stroke()
  }, 128, 512)
  const zebra = markingMaterial((c, w, h) => { c.fillStyle = white; c.fillRect(0, 0, w, h) }, 8, 8)
  for (const c of CROSS) {
    // a zebra on each side of the junction, the stop line before it, and the ◇ 30 and 50 m
    // before it, in the lane that drives toward it
    for (const s of [1, -1]) {
      const zc = c.z + s * (c.w / 2 + 2.3)
      for (let x = -ROAD_HALF + 0.5; x < ROAD_HALF - 0.3; x += 0.9) group.add(decal(x + 0.22, zc, 0.45, 3, zebra))
      const lane = s > 0 ? -1.75 : 1.75
      group.add(decal(lane, zc + s * 2.4, 3.2, 0.35, zebra))
      for (const d of [30, 50]) group.add(decal(lane, zc + s * d, 1.6, 5.5, diamond))
    }
  }
  // near the start (photo): the ◇ marks in both lanes ahead of the first crossing, and gutter
  // grates along both kerbs every 8-14 m
  for (const [x, z] of [[1.75, 575], [-1.75, 562], [1.75, 548]]) group.add(decal(x, z, 1.6, 5.5, diamond))
  const grate = markingMaterial((c, w, h) => {
    c.fillStyle = '#2a2826'; c.fillRect(0, 0, w, h); c.fillStyle = '#0c0b0a'
    for (let y = 4; y < h - 3; y += 6) c.fillRect(3, y, w - 6, 3)
    c.strokeStyle = '#4a4744'; c.lineWidth = 2; c.strokeRect(1, 1, w - 2, h - 2)
  }, 24, 64)
  let gz = STREET.z1 - 5
  for (let k = 0; gz > 200; k++, gz -= 8 + ((k * 37) % 7)) for (const s of [-1, 1]) {
    if (!streetSpans(gz - 1, gz + 1).length || streetSpans(gz - 1, gz + 1)[0][1] - streetSpans(gz - 1, gz + 1)[0][0] < 2) continue
    group.add(decal(s * (ROAD_HALF - 0.22), gz + s * 2.5, 0.38, 0.95, grate))
  }
}
// The darker band down the middle of each lane (photo): oil and rubber dropped between the wheel
// tracks. A soft-edged translucent strip following the road, blotchy along its length.
function laneBandMaterial() {
  const t = canvasTexture(64, 512, (c, w, h) => {
    c.clearRect(0, 0, w, h)
    let blot = 0.5
    for (let y = 0; y < h; y += 2) {
      blot += (Math.random() - 0.5) * 0.16; blot = Math.max(0.25, Math.min(1, blot))
      for (let x = 0; x < w; x += 4) {
        const u = (x + 2) / w - 0.5, prof = Math.exp(-u * u / (2 * 0.2 * 0.2))
        const a = Math.min(1, 1.3 * prof * blot * (0.75 + 0.25 * Math.random()))
        c.fillStyle = `rgba(48,45,42,${a.toFixed(3)})`; c.fillRect(x, y, 4, 2)
      }
    }
  })
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  const m = new THREE.MeshStandardMaterial({ map: t, transparent: true, opacity: 0.6, roughness: 0.8, depthWrite: false })
  m.userData.marking = true
  m.name = 'laneBand'
  return m
}
function laneBand(x, z0, z1, mat, dy, segZ) {
  const W = 1.1, g = new THREE.PlaneGeometry(W, z1 - z0, 1, segZ).rotateX(-Math.PI / 2)
  const p = g.attributes.position, uv = g.attributes.uv
  for (let i = 0; i < p.count; i++) {
    const lx = p.getX(i), xx = lx + x, z = p.getZ(i) + (z0 + z1) / 2
    p.setXYZ(i, xx, streetY(z) + dy, z)
    uv.setXY(i, lx > 0 ? 1 : 0, z / 14)
  }
  return new THREE.Mesh(g, mat)
}
export function buildStreet() {
  const group = new THREE.Group()
  group.name = 'street'
  const asphalt = M.asphalt()
  group.add(strip(-ROAD_HALF, ROAD_HALF, STREET.z0, STREET.z1, 0, asphalt, 120))
  const pave = pavingMaterial()
  for (const s of [-1, 1]) {
    const [a, b] = s < 0 ? [-FRONT_X, -ROAD_HALF] : [ROAD_HALF, FRONT_X]
    for (const [z0, z1] of streetSpans(STREET.z0, STREET.z1)) {
      group.add(strip(a, b, z0, z1, 0.15, pave, Math.max(4, Math.round((z1 - z0) / 6))))
      group.add(kerb(s * (ROAD_HALF + 0.07), z0, z1, M.kerb()))
    }
  }
  // the cross streets: carriageway out to either side, with narrow pavements beyond the corners
  for (const c of CROSS) {
    for (const s of [-1, 1]) group.add(strip(s < 0 ? -50 : ROAD_HALF, s < 0 ? -ROAD_HALF : 50, c.z - c.w / 2, c.z + c.w / 2, 0, asphalt, 4))
  }
  markings(group)
  const band = laneBandMaterial()
  for (const x of [-1.75, 1.75]) {
    group.add(laneBand(x, STREET.z0, STREET.z1, band, 0.006, 120))
    group.add(laneBand(x, -2600, STREET.z0, band, -0.014, 40))
  }
  // beyond the modelled street: the road carrying on up toward the mountain
  group.add(strip(-ROAD_HALF - 3, ROAD_HALF + 3, -2600, STREET.z0, -0.02, asphalt, 40))
  return group
}
