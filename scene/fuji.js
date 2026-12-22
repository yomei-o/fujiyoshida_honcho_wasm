// Mt Fuji and the land between it and the town, from real elevation data (国土地理院 標高タイル
// DEM10B, resampled by bake/fujidem.mjs into scene/models/fuji_dem.js on a 50 m grid). Its
// texture (assets/fuji_tex.jpg, same tool) carries the snow, rock and forest, with the fine
// relief the 50 m mesh cannot resolve shaded in.
import * as THREE from 'three'
import { GRID, DATA } from './models/fuji_dem.js'
import { GRID_HI, DATA_HI } from './models/fuji_dem_hi.js'

function decode(b64) {
  const bin = typeof atob === 'function' ? atob(b64) : Buffer.from(b64, 'base64').toString('binary')
  const u8 = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i)
  return new Uint16Array(u8.buffer)
}

// The cone that shows above the town gets its own, sharper texture (same tool).
export const CONE = { x0: -7000, x1: 7000, z0: -20000, z1: -9000 }
const mats = new Map()
function material(file) {
  if (mats.has(file)) return mats.get(file)
  const t = new THREE.TextureLoader().load(file)
  t.colorSpace = THREE.SRGBColorSpace
  // fully rough: at 16 km no sun glare off the slopes (the GGX term lit the whole backlit cone)
  const m = new THREE.MeshStandardMaterial({ map: t, roughness: 1, color: 0xffffff })
  m.name = 'fuji'
  mats.set(file, m)
  return m
}
function terrain() {
  const hs = decode(DATA), { x0, x1, z0, z1, nx, nz, step } = GRID
  const pos = new Float32Array(nx * nz * 3), uv = new Float32Array(nx * nz * 2), uvc = new Float32Array(nx * nz * 2)
  const idx = [], idc = []
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, x = x0 + i * step, z = z0 + j * step
    let h = hs[k] / 10 - 500
    // near the town, keep the ground under the street's line (the street is modelled on its own)
    const near = Math.max(0, Math.min(1, (z + 4000) / 3000)), corridor = Math.max(0, 1 - Math.abs(x) / 600)
    h -= near * corridor * 40 + near * 10
    pos.set([x, h, z], k * 3)
    uv.set([(x - x0) / (x1 - x0), 1 - (z - z0) / (z1 - z0)], k * 2)
    uvc.set([(x - CONE.x0) / (CONE.x1 - CONE.x0), 1 - (z - CONE.z0) / (CONE.z1 - CONE.z0)], k * 2)
  }
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1
    const x = x0 + (i + 0.5) * step, z = z0 + (j + 0.5) * step
    const inCone = x > CONE.x0 && x < CONE.x1 && z > CONE.z0 && z < CONE.z1
    const inHi = x > GRID_HI.x0 && x < GRID_HI.x1 && z > GRID_HI.z0 && z < GRID_HI.z1
    if (inHi) continue   // drawn by the fine mesh
    ;(inCone ? idc : idx).push(a, c, b, b, c, d)   // faces up (i along x, j along z)
  }
  const out = []
  // the fine mesh over the upper mountain (25 m) in 2x2 tiles, each with its own ~3 m texture
  {
    const hh = decode(DATA_HI), H = GRID_HI, hx = (H.nx - 1) / 2, hz = (H.nz - 1) / 2
    // normals over the whole fine grid first, so the tiles meet without a shading seam
    const full = new THREE.PlaneGeometry(1, 1, H.nx - 1, H.nz - 1), fp = full.attributes.position
    for (let j = 0; j < H.nz; j++) for (let i = 0; i < H.nx; i++) fp.setXYZ(j * H.nx + i, H.x0 + i * H.step, hh[j * H.nx + i] / 10 - 500, H.z0 + j * H.step)
    full.computeVertexNormals()
    const fn = full.attributes.normal
    for (let ty = 0; ty < 2; ty++) for (let tx = 0; tx < 2; tx++) {
      const i0 = Math.floor(tx * hx), i1 = Math.floor((tx + 1) * hx), j0 = Math.floor(ty * hz), j1 = Math.floor((ty + 1) * hz)
      const tw = (H.x1 - H.x0) / 2, th = (H.z1 - H.z0) / 2, X0 = H.x0 + tx * tw, Z0 = H.z0 + ty * th
      const nx = i1 - i0 + 1, nz = j1 - j0 + 1
      const p2 = new Float32Array(nx * nz * 3), n2 = new Float32Array(nx * nz * 3), u2 = new Float32Array(nx * nz * 2), i2 = []
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        const k = j * nx + i, gi = i0 + i, gj = j0 + j, x = H.x0 + gi * H.step, z = H.z0 + gj * H.step
        p2.set([x, hh[gj * H.nx + gi] / 10 - 500, z], k * 3)
        const q = gj * H.nx + gi; n2.set([fn.getX(q), fn.getY(q), fn.getZ(q)], k * 3)
        u2.set([(x - X0) / tw, 1 - (z - Z0) / th], k * 2)
      }
      for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
        const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1
        i2.push(a, c, b, b, c, d)
      }
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.BufferAttribute(p2, 3))
      g.setAttribute('uv', new THREE.BufferAttribute(u2, 2))
      g.setAttribute('normal', new THREE.BufferAttribute(n2, 3))
      g.setIndex(i2)
      const mesh = new THREE.Mesh(g, material(`assets/fuji_hi_${tx}${ty}.jpg`))
      mesh.userData.distant = true
      out.push(mesh)
    }
  }
  for (const [ids, uvs, file] of [[idx, uv, 'assets/fuji_tex.jpg'], [idc, uvc, 'assets/fuji_cone.jpg']]) {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
    g.setIndex(ids); g.computeVertexNormals()
    const mesh = new THREE.Mesh(g, material(file))
    mesh.userData.distant = true
    out.push(mesh)
  }
  return out
}
export function buildFuji() {
  const g = new THREE.Group()
  g.name = 'fuji'
  g.add(...terrain())
  return g
}
