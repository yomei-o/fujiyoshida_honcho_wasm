// Walk the built three.js scene and hand every texture, material and mesh to a sink:
// FileSink writes a KCSN file (Node bake, native tools), the page's sink feeds the WASM.
// The layout is read by src/scene.cpp (parseScene).
//
// Moving parts (the train, gate arms, wheels) are found by posing the scene at a few times
// and comparing world matrices; their meshes are exported at the rest pose with a mover id,
// and the page sends each mover's  current * inverse(rest)  matrix every frame. Materials whose
// emissive intensity changes (warning lamps, LED arrows, head/tail lights) are flagged too.
import * as THREE from 'three'
import { REST_T } from './scene.js'

export const MAT_FLAGS = { transparent: 1, double: 2, back: 4, vcolor: 8, basic: 16, nodepth: 32, additive: 64, sea: 128, anim: 256, marking: 512, foliage: 1024, wire: 2048 }
export const MESH_FLAGS = { uv: 1, col: 2, gain: 4, noGI: 8, distant: 16 }

const MAX_TEX = Number(globalThis.process?.env?.MAX_TEX ?? 2048)

function canvas(w, h) {
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  return c
}

// RGBA8 pixels of a texture, row 0 = top of the image, at most MAX_TEX on a side.
function readPixels(tex) {
  const img = tex.image
  if (!img) return null
  const w = img.width, h = img.height
  if (!w || !h) return null
  // Note: a node-canvas Canvas has a data() method; only real pixel arrays count here.
  if (img.data && typeof img.data !== 'function' && img.data.length) {
    const d = img.data, n = w * h, ch = d.length / n
    const f = d instanceof Uint8Array || d instanceof Uint8ClampedArray ? 1 : 255
    const out = new Uint8Array(n * 4)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      // DataTextures are stored bottom row first.
      const si = ((h - 1 - y) * w + x) * ch, di = (y * w + x) * 4
      for (let k = 0; k < 4; k++) {
        const v = k < ch ? d[si + k] * f : (k === 3 ? 255 : ch === 1 ? d[si] * f : 0)
        out[di + k] = Math.max(0, Math.min(255, Math.round(v)))
      }
    }
    return { w, h, data: out, dataTex: true }
  }
  // Canvas, <img> or ImageBitmap: draw into a 2D canvas (shrinking large ones).
  let s = 1
  while (Math.max(w * s, h * s) > MAX_TEX) s /= 2
  const tw = Math.max(1, Math.round(w * s)), th = Math.max(1, Math.round(h * s))
  const c = canvas(tw, th)
  const x = c.getContext('2d', { willReadFrequently: true })
  x.imageSmoothingQuality = 'high'
  x.drawImage(img, 0, 0, tw, th)
  const d = x.getImageData(0, 0, tw, th).data
  return { w: tw, h: th, data: new Uint8Array(d.buffer, d.byteOffset, d.byteLength), dataTex: false }
}

function hidden(o) {
  for (let p = o; p; p = p.parent) if (!p.visible) return true
  return false
}
function flagged(o, key) {
  for (let p = o; p; p = p.parent) if (p.userData[key]) return true
  return false
}

// Meshes (and instances) whose world matrix depends on time, and materials whose emissive
// intensity does.
function findAnimated(scene, animate) {
  const meshes = []
  scene.traverse(o => { if (o.isMesh) meshes.push(o) })
  const snap = () => {
    const m = new Map(), e = new Map()
    const im = new THREE.Matrix4()
    for (const o of meshes) {
      const list = [o.matrixWorld.clone()]
      if (o.isInstancedMesh) for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, im); list.push(im.clone()) }
      m.set(o, list)
      const mat = o.material
      if (mat && !Array.isArray(mat) && mat.emissiveIntensity !== undefined) e.set(mat, mat.emissiveIntensity)
    }
    return { m, e }
  }
  const times = [REST_T, REST_T + 1.3, REST_T + 31, REST_T + 50, REST_T + 75.6]
  const snaps = times.map(t => { animate(t); return snap() })
  animate(REST_T)
  const rest = snap()
  const movingMesh = new Set(), movingInst = new Map(), animMats = new Set()
  for (const s of snaps) {
    for (const o of meshes) {
      const a = rest.m.get(o), b = s.m.get(o)
      if (!a[0].equals(b[0])) movingMesh.add(o)
      for (let i = 1; i < a.length; i++) if (!a[i].equals(b[i])) {
        if (!movingInst.has(o)) movingInst.set(o, new Set())
        movingInst.get(o).add(i - 1)
      }
    }
    for (const [mat, v] of s.e) if (rest.e.get(mat) !== v) animMats.add(mat)
  }
  return { movingMesh, movingInst, animMats }
}

export async function walkScene(scene, animate, sink, progress) {
  const textures = new Map(), materials = new Map()
  const { movingMesh, movingInst, animMats } = findAnimated(scene, animate)
  animate(REST_T)

  let nTex = 0, nMat = 0
  function texId(t) {
    if (!t) return -1
    if (textures.has(t)) return textures.get(t)
    // Clones of one image (surface() clones per material for its repeat) share an entry: the
    // repeat is baked into the UVs.
    const key = t.source.uuid + ':' + t.wrapS + ':' + t.wrapT + ':' + t.colorSpace + ':' + t.flipY
    if (textures.has(key)) { textures.set(t, textures.get(key)); return textures.get(key) }
    const px = readPixels(t)
    if (!px) { console.warn('unreadable texture', t.name, t.image && t.image.constructor.name, t.image && t.image.width); textures.set(t, -1); return -1 }
    const flags = (t.wrapS === THREE.RepeatWrapping ? 1 : 0) | (t.wrapT === THREE.RepeatWrapping ? 2 : 0) |
      (t.colorSpace === THREE.SRGBColorSpace ? 4 : 0) | (px.dataTex || t.flipY ? 8 : 0)
    sink.texture(px.w, px.h, flags, t.name || '', px.data)
    textures.set(t, nTex); textures.set(key, nTex)
    return nTex++
  }
  const anim = []   // { material, id } for the page to drive
  function matId(m) {
    if (materials.has(m)) return materials.get(m)
    const c = m.color ?? new THREE.Color(1, 1, 1)
    const animated = animMats.has(m)
    const ei = m.emissiveIntensity ?? 1
    const e = m.emissive ? m.emissive.clone().multiplyScalar(animated ? 1 : ei) : new THREE.Color(0, 0, 0)
    const maps = new Int32Array([texId(m.map), texId(m.emissiveMap), texId(m.alphaMap)])
    const f = new Float32Array([c.r, c.g, c.b, e.r, e.g, e.b, m.roughness ?? 1, m.metalness ?? 0, m.opacity ?? 1, m.alphaTest ?? 0])
    const F = MAT_FLAGS
    const flags = (m.transparent ? F.transparent : 0) | (m.side === THREE.DoubleSide ? F.double : 0) |
      (m.side === THREE.BackSide ? F.back : 0) | (m.vertexColors ? F.vcolor : 0) |
      (m.isMeshBasicMaterial ? F.basic : 0) | (m.depthWrite === false ? F.nodepth : 0) |
      (m.blending === THREE.AdditiveBlending ? F.additive : 0) | (m.userData.sea ? F.sea : 0) |
      (animated ? F.anim : 0) | (m.userData.marking ? F.marking : 0) | (m.userData.foliage ? F.foliage : 0) | (m.userData.wire ? F.wire : 0)
    const info = { type: m.type, name: m.name, weather: m.userData.weather ?? null }
    sink.material(f, maps, flags, JSON.stringify(info))
    materials.set(m, nMat)
    if (animated) anim.push({ material: m, id: nMat, intensity: ei })
    return nMat++
  }

  // Movers: one per moving mesh, or per moving instance of an instanced mesh.
  const movers = []
  const moverOf = new Map()
  const unknown = new Set()
  const items = []
  scene.updateMatrixWorld(true)
  scene.traverse(o => {
    if (!o.isMesh || o.isSkinnedMesh) return
    if (hidden(o)) return
    if (Array.isArray(o.material)) { unknown.add('multi-material ' + o.name); return }
    if (!o.material.isMeshStandardMaterial && !o.material.isMeshBasicMaterial) {
      unknown.add(o.material.type + ' ' + (o.material.name || o.name))
      return
    }
    const count = o.isInstancedMesh ? o.count : 1
    for (let i = 0; i < count; i++) {
      const inst = o.isInstancedMesh ? i : -1
      let mover = -1
      const moves = movingMesh.has(o) || (inst >= 0 && movingInst.get(o)?.has(inst))
      if (moves) {
        const key = inst >= 0 ? o.uuid + ':' + inst : o.uuid
        if (!moverOf.has(key)) {
          const rest = o.matrixWorld.clone()
          if (inst >= 0) { const im = new THREE.Matrix4(); o.getMatrixAt(inst, im); rest.multiply(im) }
          moverOf.set(key, movers.length)
          movers.push({ mesh: o, instance: inst, restInv: rest.clone().invert() })
        }
        mover = moverOf.get(key)
      }
      items.push({ mesh: o, instance: inst, mover })
    }
  })
  for (const u of unknown) console.warn('skipped:', u)
  sink.begin(movers.length)

  const m4 = new THREE.Matrix4(), im = new THREE.Matrix4(), nm = new THREE.Matrix3(), v = new THREE.Vector3()
  const uvm = new THREE.Matrix3(), uv2 = new THREE.Vector2()
  const ic = new THREE.Color()
  let done = 0
  for (const { mesh, instance, mover } of items) {
    const g = mesh.geometry
    const p = g.attributes.position
    if (!p) continue
    if (!g.attributes.normal) g.computeVertexNormals()
    const n = g.attributes.normal, uv = g.attributes.uv, col = g.attributes.color
    const gain = g.attributes.emissiveGain
    m4.copy(mesh.matrixWorld)
    let tint = null
    if (instance >= 0) {
      mesh.getMatrixAt(instance, im)
      m4.multiply(im)
      if (mesh.instanceColor) { mesh.getColorAt(instance, ic); tint = ic }
    }
    nm.getNormalMatrix(m4)
    const nv = p.count, idx = g.index, ni = idx ? idx.count : nv
    const mat = mesh.material
    const material = matId(mat)
    const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3)
    for (let j = 0; j < nv; j++) {
      v.fromBufferAttribute(p, j).applyMatrix4(m4).toArray(pos, j * 3)
      v.fromBufferAttribute(n, j).applyNormalMatrix(nm).toArray(nrm, j * 3)
    }
    let uvA = null, colA = null, gainA = null
    if (uv) {
      // Texture repeat / offset / rotation are baked into the UVs.
      const t = mat.map ?? mat.emissiveMap ?? mat.alphaMap
      let xf = false
      if (t) { t.updateMatrix(); uvm.copy(t.matrix); xf = !uvm.equals(new THREE.Matrix3()) }
      uvA = new Float32Array(nv * 2)
      for (let j = 0; j < nv; j++) {
        uv2.set(uv.getX(j), uv.getY(j))
        if (xf) uv2.applyMatrix3(uvm)
        uvA[j * 2] = uv2.x; uvA[j * 2 + 1] = uv2.y
      }
    }
    if ((col && mat.vertexColors) || tint) {
      colA = new Float32Array(nv * 3)
      for (let j = 0; j < nv; j++) {
        const use = col && mat.vertexColors
        colA[j * 3] = use ? col.getX(j) : 1; colA[j * 3 + 1] = use ? col.getY(j) : 1; colA[j * 3 + 2] = use ? col.getZ(j) : 1
        if (tint) { colA[j * 3] *= tint.r; colA[j * 3 + 1] *= tint.g; colA[j * 3 + 2] *= tint.b }
      }
    }
    if (gain) { gainA = new Float32Array(nv); for (let j = 0; j < nv; j++) gainA[j] = gain.getX(j) }
    const ia = new Uint32Array(ni)
    for (let j = 0; j < ni; j++) ia[j] = idx ? idx.getX(j) : j
    if (m4.determinant() < 0) for (let j = 0; j < ni; j += 3) { const t = ia[j + 1]; ia[j + 1] = ia[j + 2]; ia[j + 2] = t }
    const flags = (flagged(mesh, 'noGI') ? MESH_FLAGS.noGI : 0) | (flagged(mesh, 'distant') ? MESH_FLAGS.distant : 0)
    await sink.mesh({ material, mover, flags, pos, nrm, uv: uvA, col: colA, gain: gainA, idx: ia })
    if (progress) await progress(++done, items.length)
  }
  return { movers, anim }
}

// Node: collect everything into one KCSN file image.
export class FileSink {
  constructor() {
    this.nTex = 0; this.nMat = 0; this.nMesh = 0; this.nMovers = 0
    this.tex = []; this.mat = []; this.meshes = []
    this.stats = { vertices: 0, triangles: 0 }
  }
  static enc(parts) {
    const chunks = []
    for (const p of parts) {
      if (typeof p === 'string') {
        const b = new TextEncoder().encode(p)
        chunks.push(new Uint8Array(new Uint32Array([b.length]).buffer), b, new Uint8Array((4 - b.length % 4) % 4))
      } else if (Array.isArray(p)) chunks.push(new Uint8Array(new Int32Array(p).buffer))
      else chunks.push(new Uint8Array(p.buffer, p.byteOffset, p.byteLength).slice())
    }
    return FileSink.join(chunks)
  }
  static join(a) {
    const r = new Uint8Array(a.reduce((s, b) => s + b.length, 0))
    let o = 0
    for (const b of a) { r.set(b, o); o += b.length }
    return r
  }
  begin(nMovers) { this.nMovers = nMovers }
  texture(w, h, flags, name, rgba) { this.tex.push(FileSink.enc([[w, h, flags], name, rgba])); this.nTex++ }
  material(f, maps, flags, info) { this.mat.push(FileSink.enc([f.subarray(0, 6), maps, f.subarray(6), [flags], info])); this.nMat++ }
  mesh(m) {
    const nv = m.pos.length / 3
    const flags = (m.uv ? 1 : 0) | (m.col ? 2 : 0) | (m.gain ? 4 : 0) | m.flags
    const parts = [[m.material, m.mover, nv, m.idx.length, flags], m.pos, m.nrm]
    if (m.uv) parts.push(m.uv)
    if (m.col) parts.push(m.col)
    if (m.gain) parts.push(m.gain)
    parts.push(m.idx)
    this.meshes.push(FileSink.enc(parts)); this.nMesh++
    this.stats.vertices += nv; this.stats.triangles += m.idx.length / 3
  }
  bytes() {
    const head = FileSink.enc([new TextEncoder().encode('KCSN'), [1, this.nMovers, this.nTex, this.nMat, this.nMesh]])
    return FileSink.join([head, ...this.tex, ...this.mat, ...this.meshes])
  }
}
