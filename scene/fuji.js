// Mt Fuji and the land between it and the town, from real elevation data (国土地理院 標高タイル
// DEM10B, resampled by bake/fujidem.mjs into scene/models/fuji_dem.js on a 50 m grid). Its
// texture (assets/fuji_tex.jpg, same tool) carries the snow, rock and forest, with the fine
// relief the 50 m mesh cannot resolve shaded in.
import * as THREE from 'three'
import { GRID, DATA } from './models/fuji_dem.js'

function decode(b64) {
  const bin = typeof atob === 'function' ? atob(b64) : Buffer.from(b64, 'base64').toString('binary')
  const u8 = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i)
  return new Uint16Array(u8.buffer)
}

function terrain() {
  const hs = decode(DATA), { x0, x1, z0, z1, nx, nz, step } = GRID
  const pos = new Float32Array(nx * nz * 3), uv = new Float32Array(nx * nz * 2), idx = []
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, x = x0 + i * step, z = z0 + j * step
    let h = hs[k] / 10 - 500
    // near the town, keep the ground under the street's line (the street is modelled on its own)
    const near = Math.max(0, Math.min(1, (z + 4000) / 3000)), corridor = Math.max(0, 1 - Math.abs(x) / 600)
    h -= near * corridor * 40 + near * 10
    pos.set([x, h, z], k * 3)
    uv.set([(x - x0) / (x1 - x0), 1 - (z - z0) / (z1 - z0)], k * 2)
  }
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1
    idx.push(a, c, b, b, c, d)   // faces up (i along x, j along z)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  g.setIndex(idx); g.computeVertexNormals()
  const t = new THREE.TextureLoader().load('assets/fuji_tex.jpg')
  t.colorSpace = THREE.SRGBColorSpace
  const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.95, color: 0xffffff })
  m.name = 'fuji'
  const mesh = new THREE.Mesh(g, m)
  mesh.userData.distant = true
  return mesh
}

export function buildFuji() {
  const g = new THREE.Group()
  g.name = 'fuji'
  g.add(terrain())
  return g
}
