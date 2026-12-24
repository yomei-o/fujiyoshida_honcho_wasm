// Street furniture: the ornamental street lamps (dark-brown poles with a swan-neck arm and
// hexagonal lantern heads, a pole banner below), and concrete utility poles with the tangle of
// distribution lines, service drops and transformers over the street.
import * as THREE from 'three'
import { M, paint } from './materials.js'
import { ROAD_HALF, FRONT_X, STREET, streetY, inCross, CROSS } from './world.js'
import { flagTexture } from './showa.js'

let seed = 31
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
// a second stream for the pole hardware added later, so the poles' spacing and the wires
// (rnd()) stay where they were
let seed2 = 7717
const rnd2 = () => ((seed2 = (seed2 * 16807) % 2147483647) - 1) / 2147483646

function tubeAlong(points, r, mat, radial = 8, segs = 0) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)))
  return new THREE.Mesh(new THREE.TubeGeometry(curve, segs || Math.max(8, points.length * 6), r, radial, false), mat)
}
// Hexagonal lantern: a tapered frosted body (lit), a dark frame, cap and finial.
function lanternHead(mat, glow) {
  const g = new THREE.Group()
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.17, 0.62, 6, 1, true), glow)
  g.add(body)
  const bottom = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.02, 6), glow); bottom.position.y = -0.31; g.add(bottom)
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2
    const e = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.66, 0.025), mat)
    e.position.set(Math.cos(a) * 0.215, 0, Math.sin(a) * 0.215)
    e.rotation.set(0, -a, 0); e.rotateZ(0.14 * 1); g.add(e)
  }
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.34, 0.2, 6), mat); cap.position.y = 0.41; g.add(cap)
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.04, 6), mat); rim.position.y = 0.31; g.add(rim)
  const fin = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 0.14, 6), mat); fin.position.y = 0.56; g.add(fin)
  return g
}
function bannerTexture() {
  const c = document.createElement('canvas'); c.width = 96; c.height = 320
  const x = c.getContext('2d')
  x.fillStyle = '#f2f0ea'; x.fillRect(0, 0, 96, 320)
  x.fillStyle = '#1e3570'; x.fillRect(0, 0, 96, 40); x.fillRect(0, 280, 96, 40)
  x.fillStyle = '#1e3570'; x.font = 'bold 30px "Hiragino Mincho ProN", serif'; x.textAlign = 'center'
  ;['本', '町', '通', '商', '店', '街'].forEach((ch, i) => x.fillText(ch, 48, 75 + i * 36))
  const t = new THREE.CanvasTexture(c)
  return t
}
function streetLamp(group, x, z, side, m) {
  const y0 = streetY(z) + 0.15
  const H = 5.4
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.1, H, 12), m.pole)
  pole.position.set(x, y0 + H / 2, z); group.add(pole)
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.5, 12), m.pole)
  base.position.set(x, y0 + 0.25, z); group.add(base)
  // swan-neck arm reaching over the road with the upper lantern, a shorter one lower down
  const s = -side
  // one short arm and a small head (photo: slim dark posts, no lamp tunnel over the road)
  const arms = [[H, 0.7, 0.45]]
  for (const [hy, reach, drop] of arms) {
    const pts = [[x, y0 + hy - 0.8, z], [x + s * 0.12, y0 + hy - 0.1, z], [x + s * reach * 0.55, y0 + hy + 0.22, z], [x + s * reach, y0 + hy + 0.05, z], [x + s * reach, y0 + hy - drop * 0.4, z]]
    group.add(tubeAlong(pts, 0.035, m.pole))
    const head = lanternHead(m.frame, m.glow)
    head.scale.setScalar(0.62)
    head.position.set(x + s * reach, y0 + hy - drop * 0.75, z)
    group.add(head)
  }
  // a lit sign box on the pole at eye level (the street's name and the block), as in the photo
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.95, 0.3), m.signBox)
  box.position.set(x + s * 0.17, y0 + 2.35, z); group.add(box)
  for (const dz of [-1, 1]) {
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.86), m.banner)
    face.position.set(x + s * 0.17, y0 + 2.35, z + dz * 0.152); face.rotation.y = dz > 0 ? 0 : Math.PI
    group.add(face)
  }
  // flowers tied to the pole
  if (rnd() < 0.6) {
    for (let k = 0; k < 5; k++) {   // a spray of small blooms, not a ball
      const f = new THREE.Mesh(new THREE.IcosahedronGeometry(0.05 + rnd() * 0.04, 0), m.flowers)
      f.position.set(x - s * 0.05 + (rnd() - 0.5) * 0.25, y0 + 1.1 + rnd() * 0.7, z + (rnd() - 0.5) * 0.25); group.add(f)
    }
  }
}
let seedF = 9001
let flagMats = null
function utilityPole(group, x, z, m, H = 11.5) {
  flagMats ??= [0, 1, 2, 3].map(() => new THREE.MeshStandardMaterial({ map: flagTexture(), roughness: 0.9, name: 'assocFlag' }))
  const y0 = streetY(z) + 0.15
  const p = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.15, H, 12), m.concrete)
  p.position.set(x, y0 + H / 2, z); group.add(p)
  const tops = []
  // cross-arms with insulators at two levels
  for (const [hy, len] of [[H - 0.4, 1.8], [H - 1.4, 1.5]]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(len, 0.09, 0.09), m.steel)
    arm.position.set(x, y0 + hy, z); group.add(arm)
    for (const dx of [-len / 2 + 0.12, 0.25, len / 2 - 0.12]) {
      const ins = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.14, 8), m.insulator)
      ins.position.set(x + dx, y0 + hy + 0.11, z); group.add(ins)
      tops.push([x + dx, y0 + hy + 0.19, z])
    }
  }
  // equipment (photo: most poles carry something): a bank of two or three transformers on a
  // bracket, or a switch box; a third, short cross-arm; a yellow-and-black guard at the foot
  const out = Math.sign(-x)
  if (rnd() < 0.6) {
    const n = 2 + Math.floor(rnd() * 2)
    const br = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 1.4), m.steel)
    br.position.set(x + out * 0.3, y0 + H - 3.75, z); group.add(br)
    for (let k = 0; k < n; k++) {
      const t = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.8, 14), m.steel)
      t.position.set(x + out * 0.42, y0 + H - 3.3, z + (k - (n - 1) / 2) * 0.52); group.add(t)
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.2, 6), m.insulator)
      cap.position.set(x + out * 0.42, y0 + H - 2.8, z + (k - (n - 1) / 2) * 0.52); group.add(cap)
      // its leads up to the cross-arm (photo: thin black wires looping up from each can)
      const tz = z + (k - (n - 1) / 2) * 0.52
      group.add(sagWire([x + out * 0.42, y0 + H - 2.7, tz], [x + out * (0.3 + 0.25 * k), y0 + H - 1.3, z], -0.08, 0.008, m.cable))
    }
  } else if (rnd() < 0.5) {
    const sw = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.5, 0.45), m.steel)
    sw.position.set(x + out * 0.3, y0 + H - 3.0, z); group.add(sw)
  }
  if (rnd() < 0.5) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.08, 0.08), m.steel)
    arm.position.set(x, y0 + H - 2.2, z); group.add(arm)
  }
  if (rnd() < 0.03) {
    const guard = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.21, 1.8, 12, 1, true), m.guard)
    guard.position.set(x, y0 + 0.9, z); group.add(guard)
  }
  // a pole advert (電柱広告) facing along the street both ways: a clinic, a school, a shop
  // with its distance, white or yellow enamel (generic names only)
  if (rnd() < 0.55) {
    const mat = m.poleAds[Math.floor(rnd() * m.poleAds.length)], hy = 2.3 + rnd() * 0.6
    for (const dz of [1, -1]) {
      const ad = new THREE.Mesh(new THREE.PlaneGeometry(0.33, 1.45), mat)
      ad.position.set(x, y0 + hy, z + dz * 0.2); ad.rotation.y = dz > 0 ? 0 : Math.PI; group.add(ad)
    }
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.04, 12), m.steel)
    band.position.set(x, y0 + hy + 0.6, z); group.add(band)
  }
  // telecom cables lower down
  // telecom hardware (photo): closure boxes on the cable bundle, a black cable wrap round the
  // pole where the drops come off, now and then a small street light on an arm over the road
  for (let k = 0, n = Math.floor(rnd() * 3); k < n; k++) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.5, 0.18 + rnd() * 0.1), m.closure)
    b.position.set(x + out * (0.3 + k * 0.15), y0 + H - 3.9 - k * 0.5, z + (rnd() - 0.5) * 0.6); group.add(b)
  }
  if (rnd() < 0.7) {
    const wr = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.165, 0.5 + rnd() * 0.8, 10), m.wrap)
    wr.position.set(x, y0 + H - 4.6 - rnd(), z); group.add(wr)
  }
  if (rnd() < 0.35) {
    const ay = y0 + H - 3.0 - rnd() * 1.5
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.4, 6), m.steel)
    arm.rotation.z = Math.PI / 2 - 0.25 * out; arm.position.set(x + out * 0.68, ay + 0.15, z); group.add(arm)
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.08, 0.2), m.steel)
    head.position.set(x + out * 1.35, ay + 0.3, z); group.add(head)
  }
  if (rnd() < 0.5) {   // a third, lower cross-arm with its own insulators
    const ly = y0 + H - 2.6
    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.08, 0.08), m.steel)
    arm.position.set(x, ly, z); group.add(arm)
    for (const dx of [-0.5, 0.5]) {
      const ins = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.12, 8), m.insulator)
      ins.position.set(x + dx, ly + 0.1, z); group.add(ins)
    }
  }
  // (photo: a thick bunch of them, two or three levels of six to ten cables, lashed bundles)
  for (let k = 0; k < 9; k++) tops.push([x + (0.12 + (k % 3) * 0.07) * Math.sign(-x), y0 + H - 3.6 - Math.floor(k / 3) * 0.45 - (k % 3) * 0.06, z + ((k % 3) - 1) * 0.05])
  // the pole's number plate and owner tag at eye height (photo: small white plates)
  for (const dz of [1, -1]) {
    const tag = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.32), m.tag)
    tag.position.set(x, y0 + 1.7 + rnd() * 0.3, z + dz * 0.155); tag.rotation.y = dz > 0 ? 0 : Math.PI; group.add(tag)
  }
  // (Showa) the shopping association's flags on a bracket toward the road, every other pole
  if (((seedF = (seedF * 16807) % 2147483647) - 1) / 2147483646 < 0.6) {
    const fm = flagMats[(seedF >> 4) % flagMats.length], fx = x + out * 0.35
    const br = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.5, 5), m.steel); br.rotation.z = Math.PI / 2; br.position.set(x + out * 0.25, y0 + 4.9, z); group.add(br)
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 1.0), fm); fl.position.set(fx, y0 + 4.38, z); group.add(fl)
    const fl2 = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 1.0), fm); fl2.position.set(fx, y0 + 4.38, z - 0.005); fl2.rotation.y = Math.PI; group.add(fl2)
  }
  poleHardware(group, x, y0, z, H, out, m)
  // pole step bolts
  for (let hy = 2.2; hy < H - 2; hy += 0.45) {
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.32, 4), m.steel)
    s.rotation.z = Math.PI / 2; s.rotation.y = (hy * 7) % 3; s.position.set(x, y0 + hy, z); group.add(s)
  }
  return tops
}
function poleAdTexture(bg, fg, name, sub) {
  const c = document.createElement('canvas'); c.width = 64; c.height = 280
  const x = c.getContext('2d')
  x.fillStyle = bg; x.fillRect(0, 0, 64, 280)
  x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle'
  x.font = 'bold 34px "Hiragino Sans", sans-serif'
  const ch = [...name]; ch.forEach((k, i) => x.fillText(k, 32, 26 + i * 38))
  x.font = 'bold 15px sans-serif'; x.fillText(sub, 32, 262)
  for (let i = 0; i < 120; i++) { x.fillStyle = `rgba(90,70,40,${Math.random() * 0.12})`; x.fillRect(Math.random() * 64, Math.random() * 280, 2, 3) }
  x.fillStyle = 'rgba(80,60,30,.18)'; x.fillRect(0, 270, 64, 10)
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace
  return t
}
function guardTexture() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 128
  const x = c.getContext('2d')
  x.fillStyle = '#e0b81e'; x.fillRect(0, 0, 128, 128)
  x.fillStyle = '#1b1b1b'
  for (let i = -128; i < 256; i += 32) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + 16, 0); x.lineTo(i + 16 + 64, 128); x.lineTo(i + 64, 128); x.fill() }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 2)
  return t
}
// The clutter on a Japanese distribution pole (photo: every pole carries some): coils of spare
// telecom cable hung by the bundle, a riser pipe down the pole, steel bands where the bundles
// are lashed, the transformers' leads up to the cross-arm, a yellow-and-black pole number
// plate, now and then a drop-wire bracket with its tangle of service lines.
function poleHardware(group, x, y0, z, H, out, m) {
  const bundleY = y0 + H - 3.6
  // steel bands where the bundles are lashed to the pole
  for (let k = 0; k < 3; k++) {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.155, 0.05, 10), m.steel)
    b.position.set(x, bundleY - k * 0.45 + 0.04, z); group.add(b)
  }
  // coils of spare cable (one to three loops) hanging off the bundle beside the pole
  if (rnd2() < 0.55) {
    const n = 1 + Math.floor(rnd2() * 3), r = 0.22 + rnd2() * 0.18, dz = (rnd2() < 0.5 ? -1 : 1) * (0.5 + rnd2() * 0.8)
    const cy = bundleY - 0.45 * Math.floor(rnd2() * 2) - r * 0.9
    for (let k = 0; k < n; k++) {
      const loop = new THREE.Mesh(new THREE.TorusGeometry(r * (1 - k * 0.06), 0.012, 4, 20), m.cable)
      loop.position.set(x + out * (0.2 + k * 0.025), cy + k * 0.02, z + dz)
      loop.rotation.y = Math.PI / 2 + (rnd2() - 0.5) * 0.4; loop.rotation.x = (rnd2() - 0.5) * 0.3
      group.add(loop)
    }
    // the lashing that holds the coil to the bundle
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.08, 0.12), m.closure)
    t.position.set(x + out * 0.2, cy + r * 0.95, z + dz); group.add(t)
  }
  // a grey riser pipe down the street side of the pole (underground feed)
  if (rnd2() < 0.35) {
    const len = H - 4.2, side = rnd2() < 0.5 ? 1 : -1
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, len, 6), m.riser)
    pipe.position.set(x - out * 0.02, y0 + len / 2, z + side * 0.17); group.add(pipe)
    for (let hy = 1.2; hy < len; hy += 1.6) {
      const c = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 0.08), m.steel)
      c.position.set(x - out * 0.02, y0 + hy, z + side * 0.14); group.add(c)
    }
  }
  // pole number plate (yellow with black, high up so the linemen can read it from the road)
  if (rnd2() < 0.6) {
    for (const dz of [1, -1]) {
      const pl = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.36), m.numberPlate)
      pl.position.set(x, y0 + H - 5.4 - rnd2() * 0.5, z + dz * 0.13); pl.rotation.y = dz > 0 ? 0 : Math.PI; group.add(pl)
    }
  }
  // drop-wire bracket: a short arm toward the houses with a fan of service lines off it
  if (rnd2() < 0.4) {
    const by = bundleY - 1.1 - rnd2() * 0.5
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.05, 0.05), m.steel)
    arm.position.set(x - out * 0.4, by, z); group.add(arm)
    const tip = [x - out * 0.72, by, z]
    for (let k = 0, n = 2 + Math.floor(rnd2() * 3); k < n; k++) {
      const zz = z + (rnd2() - 0.5) * 14, bx = -out * (FRONT_X + 0.1)
      group.add(sagWire(tip, [bx, streetY(zz) + 3.6 + rnd2() * 2, zz], 0.12 + rnd2() * 0.2, 0.005, m.cable))
    }
  }
}
function sagWire(a, b, sag, r, mat) {
  const pts = []
  for (let i = 0; i <= 12; i++) {
    const t = i / 12
    pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t])
  }
  // thin (the renderer keeps a sub-pixel line, TAA turns it into coverage), few segments
  return tubeAlong(pts, r, mat, 3, 14)
}
// Overhead direction sign on a cantilever from the right-hand pavement, facing oncoming traffic:
// from the walker's side only its grey back with the stiffening rails shows (photo).
function overheadSign(group, z, m, k = 1) {
  const y0 = streetY(z) + 0.15, x = ROAD_HALF + 0.7, top = 7.4 * k
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, top, 12), m.signPole)
  pole.position.set(x, y0 + top / 2, z); group.add(pole)
  const W = 4.2 * k, H = 2.3 * k, cx = 0.6   // (photo: a modest grey board, not a wall at the vanishing point)
  for (const dy of [-0.15, 0.35]) {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, x - cx + W / 2 - 0.3, 8), m.signPole)
    arm.rotation.z = Math.PI / 2; arm.position.set((x + cx - W / 2 + 0.3) / 2, y0 + top - 0.6 + dy * k, z); group.add(arm)
  }
  const panel = new THREE.Mesh(new THREE.BoxGeometry(W, H, 0.06), m.signBack)
  panel.position.set(cx, y0 + top - 0.45 - H / 2 + 0.6, z - 0.12); group.add(panel)
  for (let i = 0; i < 3; i++) {   // horizontal rails on the back
    const r = new THREE.Mesh(new THREE.BoxGeometry(W * 0.96, 0.08, 0.08), m.signPole)
    r.position.set(cx, panel.position.y - H / 2 + H * (0.2 + i * 0.3), z - 0.06); group.add(r)
  }
  for (const dx of [-W / 4, W / 4]) {
    const v = new THREE.Mesh(new THREE.BoxGeometry(0.08, H * 0.95, 0.08), m.signPole)
    v.position.set(cx + dx, panel.position.y, z - 0.03); group.add(v)
  }
}
// Traffic signals at a junction: a pole on each near-side corner with a horizontal three-lamp
// head over the road; showing red to the street (photo, far up the street).
function signals(group, c, m) {
  for (const s of [1, -1]) {
    const z = c.z + s * (c.w / 2 + 0.8), x = s * (ROAD_HALF + 0.6), y0 = streetY(z) + 0.15
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 6.2, 10), m.signPole)
    pole.position.set(x, y0 + 3.1, z); group.add(pole)
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.6, 6), m.signPole)
    arm.rotation.z = Math.PI / 2; arm.position.set(x - s * 1.3, y0 + 5.6, z); group.add(arm)
    const hx = x - s * 2.2, hy = y0 + 5.3
    const head = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.42, 0.25), m.signalBox)
    head.position.set(hx, hy, z); group.add(head)
    ;[[0x2a6a3a, false], [0x6a5a1a, false], [0xff2010, true]].forEach(([col, on], i) => {
      const lamp = new THREE.Mesh(new THREE.CircleGeometry(0.13, 14), on ? m.red : cachedDim(col))
      lamp.position.set(hx + (i - 1) * 0.4 * s, hy, z + s * 0.13); lamp.rotation.y = s > 0 ? 0 : Math.PI
      group.add(lamp)
    })
  }
}
// Lit signs on the corner buildings of the far junction (photo: the end of the street glows).
function litSignTexture(text, bg, fg) {
  const c = document.createElement('canvas'); c.width = 96; c.height = 320
  const x = c.getContext('2d')
  x.fillStyle = bg; x.fillRect(0, 0, 96, 320)
  x.fillStyle = fg; x.font = 'bold 56px "Hiragino Sans", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'
  const ch = [...text]; ch.forEach((k, i) => x.fillText(k, 48, (i + 0.5) * 320 / ch.length))
  return new THREE.CanvasTexture(c)
}
function junctionLights(group, c, m) {
  const list = [['居酒屋', '#c21f1a', '#fff3d6'], ['カラオケ', '#f2d21a', '#1a1a1a'], ['薬', '#1a5fb4', '#ffffff'], ['ホテル', '#f4f1e8', '#b0221a'], ['焼肉', '#7a1410', '#ffe9b0'], ['理容', '#f4f1e8', '#1a3f8f']]
  let k = 0
  for (const s of [-1, 1]) for (const zs of [1, -1]) {
    const [t, bg, fg] = list[k++ % list.length]
    const tex = litSignTexture(t, bg, fg)
    const mat = new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 1.6, roughness: 0.5, name: 'litSign' })
    const z = c.z + zs * (c.w / 2 + 3 + rnd() * 6), y0 = streetY(z) + 0.15
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.9, 3.0, 0.25), mat)
    b.position.set(s * (FRONT_X - 0.55), y0 + 5.2 + rnd(), z); group.add(b)
  }
  // pedestrian signals on the near corners, red
  for (const s of [1, -1]) {
    const z = c.z + c.w / 2 + 0.8, x = s * (ROAD_HALF + 0.6), y0 = streetY(z) + 0.15
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.7, 0.2), m.signalBox)
    box.position.set(x, y0 + 2.8, z - 0.15); box.rotation.y = Math.PI / 2; group.add(box)
    const lamp = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.26), m.red)
    lamp.position.set(x + (s > 0 ? -0.11 : 0.11), y0 + 2.95, z - 0.15); lamp.rotation.y = s > 0 ? -Math.PI / 2 : Math.PI / 2; group.add(lamp)
  }
}
const dims = new Map()
const cachedDim = c => dims.get(c) ?? (dims.set(c, new THREE.MeshStandardMaterial({ color: c, roughness: 0.3, name: 'signalOff' })), dims.get(c))
export function buildLamps() {
  const group = new THREE.Group()
  group.name = 'lamps'
  const m = {
    pole: paint(0x4a3a2e, { rough: 0.5, metal: 0.3, name: 'lampPole', weather: { grime: 0.3 } }),
    frame: paint(0x3a2e25, { rough: 0.5, metal: 0.3, name: 'lampFrame' }),
    glow: new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xffd49a, emissiveIntensity: 2.4, side: THREE.DoubleSide, name: 'lampGlow' }),
    banner: new THREE.MeshStandardMaterial({ map: bannerTexture(), emissive: 0xffffff, emissiveMap: bannerTexture(), emissiveIntensity: 0.9, roughness: 0.8, name: 'banner' }),
    signBox: paint(0x3a332c, { rough: 0.5, metal: 0.3, name: 'signBox' }),
    flowers: new THREE.MeshStandardMaterial({ color: 0xd88fb8, roughness: 0.9, name: 'poleFlowers' }),
    concrete: paint(0x6c6d6a, { rough: 0.85, name: 'polConcrete', weather: { grime: 0.5, streaks: 0.4 } }), steel: paint(0x8c9092, { rough: 0.7, metal: 0.3, name: 'poleSteel', weather: { rust: 0.25, grime: 0.3 } }),
    poleAds: [['#f6f2e6', '#1a3a7a', '内科医院', 'この先100m'], ['#f3d23a', '#1a1a1a', '学習塾', '200m先'], ['#f6f2e6', '#a01a1a', '歯科', '左折50m'],
      ['#f6f2e6', '#1a5a2a', '不動産', '駅前通り'], ['#2a4a8a', '#ffffff', '整骨院', 'すぐそこ'], ['#f3d23a', '#a01a1a', '葬祭', '300m先']]
      .map(([bg, fg, n, sub]) => new THREE.MeshStandardMaterial({ map: poleAdTexture(bg, fg, n, sub), roughness: 0.4, name: 'poleAd' })),
    insulator: paint(0x8a8f8c, { rough: 0.3, name: 'insulator' }),
    riser: paint(0x8e9290, { rough: 0.5, name: 'riserPipe', weather: { grime: 0.4 } }),
    numberPlate: new THREE.MeshStandardMaterial({ roughness: 0.5, name: 'poleNumber', map: (() => {
      const c = document.createElement('canvas'); c.width = 32; c.height = 72; const x = c.getContext('2d')
      x.fillStyle = '#e8c21a'; x.fillRect(0, 0, 32, 72); x.fillStyle = '#1a1a1a'; x.fillRect(0, 0, 32, 6); x.fillRect(0, 66, 32, 6)
      x.font = 'bold 12px sans-serif'; x.textAlign = 'center'
      ;['本', '町', '37'].forEach((t, i) => x.fillText(t, 16, 22 + i * 17))
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t
    })() }),
    closure: paint(0x2a2a2a, { rough: 0.6, name: 'cableClosure' }),
    tag: new THREE.MeshStandardMaterial({ roughness: 0.5, name: 'poleTag', map: (() => {
      const c = document.createElement('canvas'); c.width = 32; c.height = 72; const x = c.getContext('2d')
      x.fillStyle = '#eeeee8'; x.fillRect(0, 0, 32, 72); x.fillStyle = '#222'; x.font = 'bold 11px sans-serif'; x.textAlign = 'center'
      ;['本町', '幹', '12', '左'].forEach((t, i) => x.fillText(t, 16, 16 + i * 16))
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t
    })() }),
    wrap: paint(0x1c1c1c, { rough: 0.7, name: 'cableWrap' }),
    cable: M.cable(),
    guard: new THREE.MeshStandardMaterial({ map: guardTexture(), roughness: 0.6, side: THREE.DoubleSide, name: 'poleGuard' }),
    signPole: paint(0x8a9094, { rough: 0.5, metal: 0.5, name: 'signPole', weather: { grime: 0.3 } }),
    signBack: paint(0xb8bcbe, { rough: 0.6, metal: 0.4, name: 'signBack', weather: { streaks: 0.4 } }),
    signalBox: paint(0x3a3f44, { rough: 0.5, metal: 0.3, name: 'signalBox' }),
    red: new THREE.MeshStandardMaterial({ color: 0x220000, emissive: 0xff2414, emissiveIntensity: 6, name: 'signalRed' }),
  }
  // overhead signs beyond the first crossing and further up (photo)
  overheadSign(group, 372, m, 0.85)   // ~220 m ahead of the start (photo), a modest board
  for (const c of CROSS) if (c.signals) { signals(group, c, m); junctionLights(group, c, m) }
  // (no ornamental lamp poles: the photo's street has only the arcade posts and utility poles)
  // utility poles on both pavements at the shop line, every ~32 m, and their lines
  for (const side of [-1, 1]) {
    let prev = null
    for (let z = STREET.z1 - 2 + side * 5; z > STREET.z0 + 10; z -= 24 + rnd() * 16) {
      if (inCross(z, 1.5)) z -= 14
      const x = side * (ROAD_HALF + 0.2)
      const tops = utilityPole(group, x, z, m, 10.5 + rnd() * 2)
      // spans pole to pole (photo: every line hangs in a visible curve, the thick telecom bundles
      // deepest, ~0.5-1 m over 30 m)
      if (prev) prev.forEach((a, k) => group.add(sagWire(a, tops[k], (k < 6 ? 0.32 : 0.55) + rnd() * 0.35, k < 6 ? 0.006 : k % 3 === 0 ? 0.022 : 0.01, m.cable)))
      // service drops to the buildings on both sides of the pole, every few metres
      for (let k = 0, n = 4 + Math.floor(rnd() * 4); k < n; k++) {
        const a = tops[6 + Math.floor(rnd() * 9)], zz = z + (rnd() - 0.5) * 22, far = rnd() < 0.3
        const bx = (far ? -side : side) * (FRONT_X + 0.1)
        group.add(sagWire(a, [bx, streetY(zz) + 4.6 + rnd() * 2.5, zz], 0.08 + rnd() * 0.15, 0.005, m.cable))
      }
      // lines across the street, at slants, sagging (photo: a tangle overhead)
      for (let k = 0, n = rnd() < 0.8 ? 1 + Math.floor(rnd() * 3) : 0; k < n; k++) {
        const a = tops[Math.floor(rnd() * tops.length)], zz = z - 3 - rnd() * 25
        group.add(sagWire(a, [-side * (ROAD_HALF + 0.2), streetY(zz) + 6 + rnd() * 4, zz], 0.45 + rnd() * 0.5, k ? 0.006 : 0.012, m.cable))
      }
      prev = tops
    }
  }
  return group
}
