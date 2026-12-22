// Page entry: build the crossing with the three.js scene modules (no renderer), stream it
// into the WASM software renderer, then run the walk. No WebGL / WebGPU anywhere: three.js is
// only used for geometry, canvases and the timetable / gate / lamp animation.
import * as THREE from 'three'
import { buildWorld } from '../bake/scene.js'
import { walkScene } from '../bake/export.js'
import { VIEWS } from '../scene/world.js'

let M_ = null
function heapBuffer() { return M_.wasmMemory?.buffer ?? M_.HEAPU8.buffer }
let u8 = null, f32 = null
function heapU8() { const b = heapBuffer(); if (!u8 || u8.buffer !== b) u8 = new Uint8Array(b); return u8 }
function heapF32() { const b = heapBuffer(); if (!f32 || f32.buffer !== b) f32 = new Float32Array(b); return f32 }

const $ = id => document.getElementById(id)
const stage = $('stage')
const params = new URLSearchParams(location.search)
const status = $('status'), bar = $('bar')
function progress(p, text) { bar.style.width = Math.round(p) + '%'; if (text) status.textContent = text }
const yieldPage = () => new Promise(r => setTimeout(r, 0))
function toggleFull() {
  const d = document, el = stage
  if (d.fullscreenElement || d.webkitFullscreenElement) (d.exitFullscreen || d.webkitExitFullscreen).call(d)
  else (el.requestFullscreen || el.webkitRequestFullscreen).call(el)
}
async function fetchBytes(url) {
  const r = await fetch(url)
  if (!r.ok) throw Error('読込エラー ' + url)
  return new Uint8Array(await r.arrayBuffer())
}

class WasmSink {
  constructor(M) { this.M = M }
  put(a) {
    if (!a) return 0
    const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength)
    const p = this.M._malloc(Math.max(4, b.length))
    heapU8().set(b, p)
    return p
  }
  begin(nMovers) { this.M._kc_begin(nMovers) }
  texture(w, h, flags, name, rgba) {
    const p = this.put(rgba)
    this.M.ccall('kc_texture', 'number', ['number', 'number', 'number', 'string', 'number'], [w, h, flags, name, p])
    this.M._free(p)
  }
  material(f, maps, flags, info) {
    const fp = this.put(f), mp = this.put(maps)
    this.M.ccall('kc_material', 'number', ['number', 'number', 'number', 'string'], [fp, mp, flags, info])
    this.M._free(fp); this.M._free(mp)
  }
  mesh(m) {
    const ptrs = [m.pos, m.nrm, m.uv, m.col, m.gain, m.idx].map(a => this.put(a))
    this.M._kc_mesh(m.material, m.mover, m.flags, m.pos.length / 3, m.idx.length, ...ptrs)
    for (const p of ptrs) if (p) this.M._free(p)
  }
}

async function boot() {
  progress(1, 'WASM と光のデータを読み込み中')
  // Time of day: ?tod=day loads the midday sky and its GI (the sun comes with the sky).
  const day = params.get('tod') === 'day'
  const [M, sky, gi] = await Promise.all([createKC(), fetchBytes(day ? 'sky_day.bin' : 'sky.bin'), fetchBytes(day ? 'gi_day.bin' : 'gi.bin')])
  M_ = M
  M._kc_threads(KC_THREADS)
  for (const [name, data, fn] of [['sky', sky, '_kc_sky'], ['gi', gi, '_kc_probes']]) {
    const p = M._malloc(data.length); heapU8().set(data, p)
    if (!M[fn](p, data.length)) console.warn('bad', name)
    M._free(p)
  }
  if (params.has('gis')) M._kc_gi_strength(parseFloat(params.get('gis')))
  if (params.has('sharpen')) M._kc_sharpen(parseFloat(params.get('sharpen')))
  if (params.has('ao') || params.has('aor')) M._kc_ao(parseFloat(params.get('ao') ?? '1'), parseFloat(params.get('aor') ?? '0'))
  progress(5, '本町通りを組み立て中（three.js のシーンのコードをそのまま実行）')
  await yieldPage()
  const steps = ['street', 'shops', 'lamps', 'fuji', 'cars', 'textures']
  const { scene, animate } = await buildWorld(async what => {
    progress(5 + (steps.indexOf(what) + 1) * 10, '組み立て中: ' + what)
    await yieldPage()
  })
  progress(40, '頂点ごとに光を当てて WASM に渡しています')
  await yieldPage()
  const sink = new WasmSink(M)
  let last = performance.now()
  const { movers, anim } = await walkScene(scene, animate, sink, async (done, total) => {
    if (performance.now() - last > 60) { progress(40 + 50 * done / total); last = performance.now(); await yieldPage() }
  })
  progress(92, '影を計算中')
  await yieldPage()
  M._kc_finish()
  const v = VIEWS[params.get('view') ?? 'start'] ?? VIEWS.start
  M._kc_view(v.x, v.z, v.yaw, v.pitch, v.hfov ?? 70)
  progress(100, '')
  run(M, animate, movers, anim)
}

const KEYS = { KeyW: 0, KeyA: 1, KeyS: 2, KeyD: 3, ShiftLeft: 4, ShiftRight: 4, ArrowLeft: 5, ArrowRight: 6, ArrowUp: 7, ArrowDown: 8 }

function run(M, animate, movers, anim) {
  const view = $('view')
  const ctx = view.getContext('2d')
  const probe = document.createElement('canvas')
  const glAvail = !!(probe.getContext('webgl2') || probe.getContext('webgl'))
  let gpuAvail = false
  navigator.gpu?.requestAdapter().then(a => { gpuAvail = !!a }, () => {})
  const engine = $('engine')
  let engineAt = 0
  document.body.classList.add('ready')
  const info = $('info')
  const STEPS = [0.25, 0.33, 0.4, 0.5, 0.6, 0.75, 1]
  let scale = Number(params.get('scale') ?? 0) || 0.5
  let lastScale = 0
  const adaptive = !params.get('scale')
  // Two modes. Resolution (default): draw every device pixel (up to 2x on high-DPI
  // screens) while standing still. Speed (?quality=0, G or the button): the resolution
  // steps down to keep a frame near 30 ms.
  const saved = (() => { try { return localStorage.getItem('fh_quality') } catch { return null } })()
  let quality = params.has('quality') ? params.get('quality') !== '0' : saved !== '0'   // resolution priority by default
  const fullRes = () => Math.min(2, window.devicePixelRatio || 1)
  let lastInput = -1e9, moveScale = 0.5
  if (quality) scale = fullRes()
  function setQuality(on) {
    quality = on
    scale = on ? fullRes() : moveScale
    lastScale = performance.now()
    try { localStorage.setItem('fh_quality', on ? '1' : '0') } catch {}
    $('quality').textContent = on ? '速度優先にする (G)' : '画質優先にする (G)'
    document.body.classList.toggle('quality', on)
  }
  setQuality(quality)
  $('quality').addEventListener('click', e => { e.stopPropagation(); setQuality(!quality) })
  // In resolution mode, walking or looking around drops to the speed
  // resolution for smoothness; standing still goes back to every pixel.
  const held = new Set()
  // Only the movement keys count as moving: Shift alone (run, or a screenshot
  // shortcut such as Cmd+Shift+4) must not drop the resolution.
  const MOVE = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'])
  addEventListener('keydown', e => { if (MOVE.has(e.code) && !e.metaKey && !e.ctrlKey && !e.altKey) held.add(e.code) })
  addEventListener('keyup', e => held.delete(e.code))
  addEventListener('blur', () => held.clear())
  addEventListener('mousemove', () => { if (document.pointerLockElement === view) lastInput = performance.now() })
  addEventListener('pointermove', e => { if (e.pointerType !== 'mouse') lastInput = performance.now() })
  let showInfo = params.get('perf') === '1'
  info.hidden = !showInfo

  const start = () => { document.body.classList.remove('help'); view.requestPointerLock?.() }
  view.addEventListener('click', start)
  $('help').addEventListener('click', start)
  addEventListener('mousemove', e => { if (document.pointerLockElement === view) M._kc_look(e.movementX, e.movementY) })
  addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey) return
    if (e.code in KEYS) { e.preventDefault(); M._kc_key(KEYS[e.code], 1); return }
    if (e.repeat) return
    if (e.code === 'KeyR') M._kc_restart()
    else if (e.code === 'KeyH') document.body.classList.toggle('help')
    else if (e.code === 'KeyF') toggleFull()
    else if (e.code === 'KeyP') { showInfo = !showInfo; info.hidden = !showInfo }
    else if (e.code === 'KeyT' && !$('tod').hidden) switchTimeOfDay()
    else if (e.code === 'KeyG') setQuality(!quality)
    else if (e.code === 'Escape') document.body.classList.add('help')
  })
  addEventListener('keyup', e => { if (e.code in KEYS) M._kc_key(KEYS[e.code], 0) })
  addEventListener('blur', () => { for (const k of Object.values(KEYS)) M._kc_key(k, 0) })
  $('full').addEventListener('click', e => { e.stopPropagation(); toggleFull() })
  // The light is baked into the vertices at load, so switching reloads with the other sky.
  const day = params.get('tod') === 'day'
  $('tod').textContent = day ? '夕方にする (T)' : '昼にする (T)'
  function switchTimeOfDay() {
    const q = new URLSearchParams(location.search)
    if (day) q.delete('tod'); else q.set('tod', 'day')
    const s = q.toString()
    location.search = s ? '?' + s : ''
  }
  $('tod').addEventListener('click', e => { e.stopPropagation(); switchTimeOfDay() })

  // Touch: drag to look, hold a second finger to walk forward.
  const touches = new Map()
  view.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse') return
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
    document.body.classList.remove('help')
    if (touches.size >= 2) M._kc_key(0, 1)
  })
  view.addEventListener('pointermove', e => {
    const t = touches.get(e.pointerId)
    if (!t) return
    M._kc_look((e.clientX - t.x) * 1.6, (e.clientY - t.y) * 1.6)
    t.x = e.clientX; t.y = e.clientY
  })
  const end = e => { touches.delete(e.pointerId); if (touches.size < 2) M._kc_key(0, 0) }
  view.addEventListener('pointerup', end)
  view.addEventListener('pointercancel', end)

  // Moving parts: current world matrix * inverse(rest), 13 floats each.
  const moverPtr = M._malloc(Math.max(1, movers.length) * 13 * 4)
  const m4 = new THREE.Matrix4(), im = new THREE.Matrix4()
  const isHidden = o => { for (let p = o; p; p = p.parent) if (!p.visible) return true; return false }
  function pose(t) {
    animate(t)
    const f = heapF32(), base = moverPtr >> 2
    movers.forEach((mv, i) => {
      m4.copy(mv.mesh.matrixWorld)
      if (mv.instance >= 0) { mv.mesh.getMatrixAt(mv.instance, im); m4.multiply(im) }
      m4.multiply(mv.restInv)
      const e = m4.elements, o = base + i * 13
      f[o] = e[0]; f[o + 1] = e[4]; f[o + 2] = e[8]; f[o + 3] = e[12]
      f[o + 4] = e[1]; f[o + 5] = e[5]; f[o + 6] = e[9]; f[o + 7] = e[13]
      f[o + 8] = e[2]; f[o + 9] = e[6]; f[o + 10] = e[10]; f[o + 11] = e[14]
      f[o + 12] = isHidden(mv.mesh) ? 0 : 1
    })
    M._kc_movers(moverPtr, movers.length)
    for (const a of anim) M._kc_emissive(a.id, a.material.emissiveIntensity)
  }

  // Scene time (drives the wind ripples).
  let t = params.has('time') ? parseFloat(params.get('time')) : 0
  let prev = performance.now(), avg = 40
  let img = null
  function frame(now) {
    const dt = Math.min(0.1, (now - prev) / 1000)
    prev = now
    t += dt
    if (held.size) lastInput = now
    if (quality) scale = now - lastInput < 400 ? moveScale : fullRes()
    const cw = Math.max(1, Math.round(stage.clientWidth * scale)), ch = Math.max(1, Math.round(stage.clientHeight * scale))
    if (view.width !== cw || view.height !== ch) { view.width = cw; view.height = ch }
    const t0 = performance.now()
    pose(t)
    const ptr = M._kc_frame(dt, t, cw, ch)
    if (!img || img.width !== cw || img.height !== ch) img = new ImageData(cw, ch)
    img.data.set(heapU8().subarray(ptr, ptr + cw * ch * 4))
    ctx.putImageData(img, 0, 0)
    const ms = performance.now() - t0
    avg = avg * 0.9 + ms * 0.1
    if (adaptive && !quality && now - lastScale > 1500) {
      const i = STEPS.indexOf(scale)
      if (avg > 45 && i > 0) { scale = STEPS[i - 1]; lastScale = now }
      else if (avg < 22 && i < STEPS.length - 1) { scale = STEPS[i + 1]; lastScale = now }
      moveScale = scale
    }
    if (showInfo) {
      const p = M._kc_info() >> 2, f = heapF32()
      info.textContent = `${cw}x${ch}  ${avg.toFixed(1)} ms  ${KC_THREADS} threads  ${f[p + 1]} clusters  ${f[p + 2]} tris  ` +
        `x ${f[p + 4].toFixed(2)} z ${f[p + 5].toFixed(2)}  t ${t.toFixed(1)}  scene ${f[p + 9].toFixed(2)}M tris`
    }
    if (now - engineAt > 500) {
      engineAt = now
      engine.innerHTML = `描画: <b>WebGL・WebGPU なし</b> — CPU（C++→WASM, ${KC_THREADS} スレッド）で描いて Canvas 2D に転送 · ` +
        `${quality ? "画質優先" : "速度優先"} ${cw}×${ch} ${avg.toFixed(0)} ms · このブラウザの WebGL ${glAvail ? 'あり' : 'なし'} / WebGPU ${gpuAvail ? 'あり' : 'なし'}（どちらも未使用）`
    }
    window.__frames = (window.__frames ?? 0) + 1
    if (fpsCap) setTimeout(() => frame(performance.now()), 1000 / fpsCap)
    else requestAnimationFrame(frame)
  }
  // ?fps=N: frames on a timer (headless checks on a shared machine leave the core free).
  const fpsCap = parseFloat(params.get('fps') ?? '0')
  requestAnimationFrame(frame)
}

boot().catch(e => {
  console.error(e)
  status.textContent = 'エラー: ' + (e?.message ?? e)
  document.body.classList.add('failed')
})
