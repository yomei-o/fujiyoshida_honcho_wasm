// Mt Fuji from the north (Fujiyoshida): a broad concave cone ~15.5 km away rising ~2,950 m
// above the town, winter snow down its upper half with the snow reaching further down the
// gullies, dark forested lower slopes, and the wooded foothills in front of it.
import * as THREE from 'three'
import { FUJI } from './world.js'

function hash(n) { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x) }
function vnoise(x, y, s) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi
  const h = (i, j) => hash(i * 157 + j * 311 + s * 1013)
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf)
  return (h(xi, yi) * (1 - u) + h(xi + 1, yi) * u) * (1 - v) + (h(xi, yi + 1) * (1 - u) + h(xi + 1, yi + 1) * u) * v
}
function fbm(x, y, s, o = 5) { let a = 0, amp = 0.5, f = 1; for (let i = 0; i < o; i++) { a += amp * vnoise(x * f, y * f, s + i); amp *= 0.5; f *= 2.03 } return a }

function fujiMesh() {
  const R = 9800, NR = 240, NS = 900, pos = [], col = [], idx = []
  for (let i = 0; i <= NR; i++) {
    const r = Math.pow(i / NR, 1.6) * R          // denser near the summit
    for (let j = 0; j < NS; j++) {
      const a = j / NS * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a)
      const t = r / R
      // concave profile with a slight crater rim and flat summit
      // Fuji's profile is close to exponential: ~30 degrees under the summit, flattening into a
      // long concave apron (the town sits on its far end)
      const Rs = 3700, e = rr => (Math.exp(-rr / Rs) - Math.exp(-R / Rs)) / (1 - Math.exp(-R / Rs))
      // a broad, nearly flat summit (~1.4 km across) with the crater rim, then the flanks
      const top = 700
      let h = FUJI.h * e(Math.max(r, top) - top * 0.85) / e(top * 0.15)
      if (r < top) h = FUJI.h - 25 * Math.pow(r / top, 2) + 20 * (vnoise(a * 9, 0, 4) - 0.5) - (r < 300 ? 60 * (1 - r / 300) : 0)
      // radial gullies (erosion valleys running down the cone), stronger mid-slope
      // sharp ridges between the gullies (ridged noise stretched down the slope), finer near
      // the top, plus the big valleys
      // gully noise across the slope in metres (arc length), so it does not crowd into a star
      // toward the summit
      const arc = a * Math.max(r, 900)
      const g = fbm(arc / 900, r * 0.0012, 3, 4), g2 = vnoise(arc / 260, r * 0.002, 9), g3 = vnoise(arc / 110, r * 0.005, 13)
      const ridge = 1 - Math.abs(g2 * 2 - 1)
      const gully = (Math.abs(g - 0.5) * 2) * 0.5 + ridge * 0.35 + g3 * 0.15
      const amp = 230 * Math.sin(Math.min(1, t * 2.2) * Math.PI) * Math.min(1, r / 1200) + 10
      h -= (1 - gully) * amp
      const x = FUJI.x + ca * r, z = FUJI.z + sa * r
      // the town sits on the mountain's lower apron: keep the near part of the cone below it
      pos.push(x, h - 30 - 120 * Math.max(0, (t - 0.8) / 0.2), z)
      // snow: above ~1,250 m over the town, lower in the gullies, patchy at its edge
      const sg = (Math.abs(g - 0.5) * 2) * 0.7 + ridge * 0.3   // snow follows the big gullies only
      const snowLine = 2050 - (1 - sg) * 700 + (fbm(a * 8, r * 0.0008, 17, 3) - 0.5) * 200
      let snow = Math.min(1, Math.max(0, (h - snowLine) / 120))
      // below ~2,400 m over the town the snow breaks into streaks: rock shows on the ribs
      const streak = vnoise(arc / 70, r * 0.003, 21)
      snow *= 1 - Math.min(1, Math.max(0, (2450 - h) / 500)) * (streak > 0.55 ? 0.85 : 0)
      const rock = [0.2, 0.26, 0.4], forest = [0.1, 0.18, 0.36]
      const low = t > 0.42 ? forest : rock.map((v, k) => v + (forest[k] - v) * Math.min(1, Math.max(0, (t - 0.32) / 0.1)))
      const s = [0.82, 0.84, 0.88]
      col.push(...low.map((v, k) => v + (s[k] - v) * snow))
    }
  }
  for (let i = 0; i < NR; i++) for (let j = 0; j < NS; j++) {
    const a = i * NS + j, b = i * NS + (j + 1) % NS, c = a + NS, d = b + NS
    idx.push(a, b, c, b, d, c)   // faces up and out
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  g.setIndex(idx); g.computeVertexNormals()
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, color: 0xffffff })
  m.name = 'fuji'
  const mesh = new THREE.Mesh(g, m)
  mesh.userData.distant = true
  return mesh
}
// Wooded foothills between the town and the mountain (2-9 km), dark against the snow.
function foothills() {
  const pos = [], col = [], idx = []
  const NX = 220, NZ = 60, x0 = -9000, x1 = 9000, z0 = -8200, z1 = -1200
  for (let i = 0; i <= NZ; i++) for (let j = 0; j <= NX; j++) {
    const x = x0 + (x1 - x0) * j / NX, z = z0 + (z1 - z0) * i / NZ
    const d = (z1 - z) / (z1 - z0)
    let h = (fbm(x * 0.0007, z * 0.0007, 41) - 0.35) * 520 * Math.min(1, d * 3) + d * 180
    h = Math.max(h, 10 + d * 60)
    pos.push(x, h, z)
    const v = 0.8 + fbm(x * 0.004, z * 0.004, 5, 3) * 0.4
    col.push(0.05 * v, 0.075 * v, 0.055 * v)
  }
  for (let i = 0; i < NZ; i++) for (let j = 0; j < NX; j++) {
    const a = i * (NX + 1) + j, b = a + 1, c = a + NX + 1, d = c + 1
    idx.push(a, c, b, b, c, d)   // faces up
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  g.setIndex(idx); g.computeVertexNormals()
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, color: 0xffffff })
  m.name = 'foothills'
  const mesh = new THREE.Mesh(g, m)
  mesh.userData.distant = true
  return mesh
}
export function buildFuji() {
  const g = new THREE.Group()
  g.name = 'fuji'
  g.add(fujiMesh())
  g.add(foothills())
  return g
}
