// node sky.mjs [name] [out]  — the HDR sky as the renderer sees it, in WORLD directions.
// Same mapping and grade as the three.js version (scene/sky.js skyRadiance): the panorama is
// rotated and tilted so its sun sits on SUN_DIR, the horizon band is warmed and the sky away
// from the sun is graded toward blue. Output 1024x512 RGBE, row 0 = zenith, column u:
//   ray = (cos e cos a, sin e, cos e sin a),  a = (u - 0.5) * 2pi,  e = (0.5 - row/H) * pi
// 'atmos' (the default): a clear sky from single Rayleigh + Mie scattering for SUN_DIR, scaled to
// the brightness of kloppenheim_06, with only the clouds of that panorama laid over it (their
// brightness relative to the sky around them), so the zenith is blue and the horizon warm.
// File: 'KCSK' u32 w u32 h, then w*h*4 bytes (R,G,B,E; value = (m+.5)/256 * 2^(E-128)).
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import * as T from 'three'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
const here = dirname(fileURLToPath(import.meta.url))
const SKIES = {
  qwantani_sunrise_puresky: { u: 0.6003, elev: 2.20 },
  kloppenheim_06_puresky: { u: 0.6130, elev: 4.66 },
}
const arg = process.argv[2] ?? 'atmos'
const ATMOS = arg === 'atmos'
const name = ATMOS ? 'kloppenheim_06_puresky' : arg
const out = resolve(here, process.argv[3] ?? '../docs/sky.bin')
// The evening sun (scene/world.js SUN_DIR) sets the brightness scale; SUN=x,y,z bakes another
// time of day with the same sun above the atmosphere (e.g. SUN=0.35,0.78,-0.52 for midday).
const SUNSET = new T.Vector3(0.24, 0.105, -0.95).normalize()
const TARGET = process.env.SUN ? new T.Vector3(...process.env.SUN.split(',').map(Number)).normalize() : SUNSET
const DAY = TARGET.y > 0.3
let SUN = SUNSET
const PU = SKIES[name].u, PE = SKIES[name].elev * Math.PI / 180

const b = readFileSync(resolve(here, '../assets/hdr', name + '_2k.hdr'))
const loader = new HDRLoader(); loader.setDataType(T.FloatType)
const tex = loader.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length))
const { width: pw, height: ph, data } = tex
function pano(u, v) {   // bilinear, v = 1 at the top row of the file
  const fx = u * pw - 0.5, fy = (1 - v) * ph - 0.5
  const x0 = Math.floor(fx), y0 = Math.floor(fy), ax = fx - x0, ay = fy - y0
  const c = [0, 0, 0]
  for (let k = 0; k < 4; k++) {
    const dx = k & 1, dy = k >> 1
    const x = (((x0 + dx) % pw) + pw) % pw, y = Math.min(ph - 1, Math.max(0, y0 + dy))
    const w = (dx ? ax : 1 - ax) * (dy ? ay : 1 - ay), i = (y * pw + x) * 4
    c[0] += data[i] * w; c[1] += data[i + 1] * w; c[2] += data[i + 2] * w
  }
  return c
}
// value noise for the dusk clouds
const chash = (i, j) => { const h = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return h - Math.floor(h) }
const cnoise = (x, y) => {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v)
  return (chash(i, j) * (1 - a) + chash(i + 1, j) * a) * (1 - b) + (chash(i, j + 1) * (1 - a) + chash(i + 1, j + 1) * a) * b
}
const cloudFbm = (x, y) => { let s = 0, w = 0.5, f = 1; for (let k = 0; k < 5; k++) { s += w * cnoise(x * f + k * 13.1, y * f - k * 7.7); w *= 0.5; f *= 2.03 } return s / 0.97 }
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
function skyRadiance(x, y, z) {
  const l = Math.hypot(x, y, z); x /= l; y /= l; z /= l
  const elev = Math.asin(Math.max(-1, Math.min(1, y)))
  const sunElev = Math.asin(SUN.y)
  const az = Math.atan2(z, x) - Math.atan2(SUN.z, SUN.x) + (PU - 0.5) * 2 * Math.PI
  const tilt = DAY ? 0 : (sunElev - PE) * (1 - sstep(sunElev, 1.55, elev))
  const pe = elev - tilt
  let u = az * 0.15915494 + 0.5; u -= Math.floor(u)
  const v = Math.min(0.999, Math.max(0.001, pe * 0.31830989 + 0.5))
  let c = pano(u, v)
  const below = sstep(0.0, -0.04, y)
  c = c.map((v, k) => v + ([0.05, 0.075, 0.095][k] - v) * below)
  const band = Math.exp(-Math.abs(y) * 9)
  c = c.map((v, k) => v * (1 + ([1.12, 0.98, 0.86][k] - 1) * band))
  const away = sstep(0.05, 0.6, Math.hypot(x - SUN.x, y - SUN.y, z - SUN.z))
  const up = sstep(0.0, 0.45, y)
  const g = up * away * 0.85 + up * 0.15
  c = c.map((v, k) => v * (1 + ([0.62, 0.82, 1.32][k] - 1) * g))
  return c
}
// ---- single-scattering atmosphere (Nishita), radiance for a unit sun irradiance
const RE = 6360e3, RA = 6420e3, HR = 8000, HM = 1200
const BR = [5.8e-6, 13.5e-6, 33.1e-6], BM = +(process.env.SKY_BM ?? 9e-6), MG = +(process.env.SKY_G ?? 0.7)
const BO = [0.65e-6, 1.881e-6, 0.085e-6]   // ozone absorption (keeps the zenith blue at a low sun)
const ozone = h => Math.max(0, 1 - Math.abs(h - 25000) / 15000)
function rayExit(oy, dx, dy, dz) {   // from (0, RE+oy, 0) along d to the top of the atmosphere
  const py = RE + oy, b = py * dy, c = py * py - RA * RA
  return -b + Math.sqrt(b * b - c)
}
function atmos(x, y, z) {
  const l = Math.hypot(x, y, z); x /= l; y /= l; z /= l
  y = Math.max(y, 0.0)
  const N = 24, L = 8, oy = 4
  const len = rayExit(oy, x, y, z), ds = len / N
  const mu = x * SUN.x + y * SUN.y + z * SUN.z
  const pr = 3 / (16 * Math.PI) * (1 + mu * mu)
  const pm = 3 / (8 * Math.PI) * ((1 - MG * MG) * (1 + mu * mu)) / ((2 + MG * MG) * Math.pow(1 + MG * MG - 2 * MG * mu, 1.5))
  let odR = 0, odM = 0, odO = 0
  const sum = [0, 0, 0]
  for (let i = 0; i < N; i++) {
    const t = (i + 0.5) * ds
    const px = x * t, py = RE + oy + y * t, pz = z * t
    const h = Math.hypot(px, py, pz) - RE
    const hr = Math.exp(-h / HR) * ds, hm = Math.exp(-h / HM) * ds
    odR += hr; odM += hm; odO += ozone(h) * ds
    // light path toward the sun
    const r = Math.hypot(px, py, pz), uy = [px / r, py / r, pz / r]
    const cosS = uy[0] * SUN.x + uy[1] * SUN.y + uy[2] * SUN.z
    const b = r * cosS, c = r * r - RA * RA, ls = -b + Math.sqrt(b * b - c), dl = ls / L
    let lR = 0, lM = 0, lO = 0, blocked = false
    for (let j = 0; j < L; j++) {
      const tl = (j + 0.5) * dl
      const qx = px + SUN.x * tl, qy = py + SUN.y * tl, qz = pz + SUN.z * tl
      const hl = Math.hypot(qx, qy, qz) - RE
      if (hl < 0) { blocked = true; break }
      lR += Math.exp(-hl / HR) * dl; lM += Math.exp(-hl / HM) * dl; lO += ozone(hl) * dl
    }
    if (blocked) continue
    for (let k = 0; k < 3; k++) {
      const tau = BR[k] * (odR + lR) + BM * 1.1 * (odM + lM) + BO[k] * (odO + lO)
      sum[k] += Math.exp(-tau) * (hr * BR[k] * pr + hm * BM * pm)
    }
  }
  return sum
}
const meanUpper = f => {   // cosine-weighted mean luminance of the upper hemisphere, away from the sun
  let a = 0, w = 0
  for (let i = 0; i < 48; i++) for (let j = 0; j < 12; j++) {
    const e = (j + 0.5) / 12 * Math.PI / 2, az = (i + 0.5) / 48 * 2 * Math.PI
    const dx = Math.cos(e) * Math.cos(az), dy = Math.sin(e), dz = Math.cos(e) * Math.sin(az)
    if (Math.hypot(dx - SUN.x, dy - SUN.y, dz - SUN.z) < 0.5) continue
    const c = f(dx, dy, dz)
    const ww = Math.sin(e) * Math.cos(e)
    a += (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) * ww; w += ww
  }
  return a / w
}
let skyFn = skyRadiance
// dusk (EVE): the sky and the sun scaled down after the grade (EVE_GAIN, EVE_SUN), so the street
// lamps and lit shop signs carry the street (photo: blue hour, the lamps already on)
const EVE_GAIN = process.env.EVE && !DAY ? +(process.env.EVE_GAIN ?? 1) : 1
const EVE_SUN = process.env.EVE && !DAY ? +(process.env.EVE_SUN ?? 1) : 1
if (ATMOS) {
  // Grade: single scattering piles up at the horizon away from the sun and leaves the zenith
  // too dark (no multiple scattering), so lower the one and lift the other.
  const graded = (x, y, z) => {
    const l = Math.hypot(x, y, z); x /= l; y /= l; z /= l
    const near = Math.hypot(x - SUN.x, y - SUN.y, z - SUN.z)
    const k = (1 - 0.6 * sstep(0.25, 1.1, near) * (1 - sstep(0.0, 0.35, y))) * (1 + 0.6 * sstep(0.05, 0.9, y))
    return [k, k, k]
  }
  const atmosG = (x, y, z) => { const a = atmos(x, y, z), g = graded(x, y, z); return [a[0] * g[0], a[1] * g[1], a[2] * g[2]] }
  const scale = meanUpper(skyRadiance) / meanUpper(atmosG) * +(process.env.SKY_GAIN ?? 1)
  SUN = TARGET   // brightness fixed by the evening sky; now the sky for the wanted sun
  // Cloud detail of the panorama: its brightness over a blurred copy (a 128x64 average).
  const LW = 128, LH = 64, low = new Float32Array(LW * LH)
  for (let y = 0; y < LH; y++) for (let x = 0; x < LW; x++) {
    let a = 0
    for (let k = 0; k < 16; k++) {
      const az = ((x + ((k & 3) + 0.5) / 4) / LW - 0.5) * 2 * Math.PI, e = (0.5 - (y + ((k >> 2) + 0.5) / 4) / LH) * Math.PI
      const c = skyRadiance(Math.cos(e) * Math.cos(az), Math.sin(e), Math.cos(e) * Math.sin(az))
      a += 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
    }
    low[y * LW + x] = a / 16
  }
  const lowAt = (x, y, z) => {
    const l = Math.hypot(x, y, z), e = Math.asin(y / l), az = Math.atan2(z, x)
    const fx = (az / (2 * Math.PI) + 0.5) * LW - 0.5, fy = (0.5 - e / Math.PI) * LH - 0.5
    const x0 = Math.floor(fx), y0 = Math.floor(fy), ax = fx - x0, ay = fy - y0
    let s = 0
    for (let k = 0; k < 4; k++) {
      const dx = k & 1, dy = k >> 1
      const xx = (((x0 + dx) % LW) + LW) % LW, yy = Math.min(LH - 1, Math.max(0, y0 + dy))
      s += low[yy * LW + xx] * (dx ? ax : 1 - ax) * (dy ? ay : 1 - ay)
    }
    return s
  }
  // The atmosphere is smooth: evaluate it on a grid and interpolate.
  const AW = 512, AH = 256, grid = new Float32Array(AW * (AH + 1) * 3)
  for (let y = 0; y <= AH; y++) for (let x = 0; x < AW; x++) {
    const az = (x / AW - 0.5) * 2 * Math.PI, e = (0.5 - y / AH) * Math.PI
    const c = atmos(Math.cos(e) * Math.cos(az), Math.sin(e), Math.cos(e) * Math.sin(az))
    grid.set(c, (y * AW + x) * 3)
  }
  const atmosAt = (x, y, z) => {
    const l = Math.hypot(x, y, z), e = Math.asin(y / l), az = Math.atan2(z, x)
    const fx = (az / (2 * Math.PI) + 0.5) * AW, fy = (0.5 - e / Math.PI) * AH
    const x0 = Math.floor(fx), y0 = Math.min(AH - 1, Math.floor(fy)), ax = fx - x0, ay = fy - y0
    const c = [0, 0, 0]
    for (let k = 0; k < 4; k++) {
      const dx = k & 1, dy = k >> 1, xx = (((x0 + dx) % AW) + AW) % AW, yy = y0 + dy
      const w = (dx ? ax : 1 - ax) * (dy ? ay : 1 - ay), i = (yy * AW + xx) * 3
      c[0] += grid[i] * w; c[1] += grid[i + 1] * w; c[2] += grid[i + 2] * w
    }
    return c
  }
  skyFn = (x, y, z) => {
    const l = Math.hypot(x, y, z); x /= l; y /= l; z /= l
    const gk = graded(x, y, z)[0]
    let c = atmosAt(x, y, z).map(v => v * scale * gk)
    const p = skyRadiance(x, y, z), lp = 0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2]
    // Clouds: brighter-than-surroundings patches of the panorama, faded near the sun (its
    // disc and glow are in the atmosphere already) and at the horizon.
    const near = Math.hypot(x - SUN.x, y - SUN.y, z - SUN.z)
    const fade = sstep(0.02, 0.12, y) * sstep(0.08, 0.35, near)
    const d = Math.min(1.8, Math.max(0.6, lp / Math.max(1e-6, lowAt(x, y, z))))
    // midday: only the brighter clouds, as thin white streaks over a clear blue sky
    const cloud = process.env.EVE ? 1 : DAY ? process.env.CLOUDS === '0' ? 1 : Math.max(1, Math.pow(d, (DAY ? 1.1 : 1.5) * fade)) : Math.pow(d, 0.85 * fade)
    // Cloud light: warm toward the sun.
    const warm = Math.max(0, cloud - 1) * (1 - sstep(0.2, 1.2, near))
    c = c.map((v, k) => v * cloud * (1 + warm * [0.35, 0.1, -0.15][k]))
    // Below the horizon: the same dark sea-ish ground as the panorama grade.
    // SAT: deeper blue for thin, dry high-altitude air (Uyuni ~3,650 m), kept off the clouds.
    // Midday hue from a plain gradient (pale at the horizon, deep blue overhead) at the
    // atmosphere's brightness: single scattering alone turns the horizon ochre.
    if (DAY) {
      const lum = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
      const t = Math.pow(Math.max(y, 0), 0.32)
      let g = [0.56 + (0.07 - 0.56) * t, 0.68 + (0.26 - 0.68) * t, 0.86 + (0.78 - 0.86) * t]   // a clear, slightly hazy winter blue (photo: pale toward the mountain, never cyan)
      const cl = Math.min(1, Math.max(0, cloud - 1) * 2.5)
      g = g.map(v => v + (1 - v) * cl)
      const gl = 0.2126 * g[0] + 0.7152 * g[1] + 0.0722 * g[2]
      // the horizon of thin high air stays bright all round, not only toward the sun
      c = g.map(v => v * lum / gl * (1 + 0.4 * (1 - t)) * (1 + 0.6 * cl) * 0.82)   // (photo: the sky a little darker than the sunlit street)
      // fair-weather clouds over the far hills and thin streaks higher up (CLOUDS=0: clear):
      // white sunlit tops, grey-blue bases, crowding toward the horizon
      if (process.env.CLOUDS !== '0') {
        const yy = Math.max(y, 0.025), px = x / yy * 0.35, pz = z / yy * 0.35
        const d = cloudFbm(px * 1.4 + 40, pz * 2.2 + 17)
        const cov = Math.min(1, Math.max(0, (d - 0.55) * 3)) * sstep(0.12, 0.3, y)   // high up only: the air round Fuji stays clear (photo)
        const top = Math.min(1, Math.max(0, (cloudFbm(px * 1.4 + 40.04, pz * 2.2 + 17.06) - d) * 5 + 0.55))
        const cl2 = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
        const white = [1.0, 0.99, 0.97].map(v => v * cl2 * (1.7 + 0.8 * top)), base = [0.72, 0.76, 0.84].map(v => v * cl2 * 1.05)
        const cc2 = base.map((v, k) => v + (white[k] - v) * top)
        c = c.map((v, k) => v + (cc2[k] - v) * cov * 0.85)
      }
    }
    // Altiplano sunset (EVE=1): lavender-blue overhead, the horizon glowing orange toward the
    // sun and pink away from it, clouds lit orange from below (the photo of the salt flat).
    if (!DAY && process.env.EVE) {
      const lum = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
      const t = Math.pow(Math.max(y, 0), 0.33)
      const toward = Math.max(0, (x * SUN.x + z * SUN.z) / Math.max(1e-6, Math.hypot(x, z) * Math.hypot(SUN.x, SUN.z)))
      // Fujiyoshida winter dusk (photo): a clear sky, pale peach-yellow along the horizon,
      // grey-blue overhead, no clouds
      const te = Math.min(1, Math.pow(Math.max(y, 0) / 0.3, 0.8))   // the glow reaches ~17 degrees up: blue in the top of the telephoto frame
      // three stops (orange at the horizon, warm yellow, pale cyan-blue overhead): a straight
      // blend of orange and blue goes grey in between
      // toward the sun the glow is orange and yellow; across from it (south, behind Fuji)
      // it fades to peach low down and a soft lavender under the blue, as on a clear winter evening
      const lerp3 = (a, b, s) => a.map((v, k) => v + (b[k] - v) * s)
      const tw = Math.pow(toward, 1.5)
      const hor = lerp3([1.0, 0.6, 0.42], [1.0, 0.47, 0.1], tw), mid = lerp3([0.9, 0.74, 0.78], [1.0, 0.74, 0.34], tw), top = [0.46, 0.66, 1.0]
      let g = te < 0.45 ? lerp3(hor, mid, te / 0.45) : lerp3(mid, top, (te - 0.45) / 0.55)
      const cl = 0
      const cc = [1.0, 0.36 + 0.2 * t, 0.12 + 0.4 * t]
      g = g.map((v, k) => v + (cc[k] - v) * cl)
      const gl = 0.2126 * g[0] + 0.7152 * g[1] + 0.0722 * g[2]
      c = g.map(v => v * lum / gl * (1.5 + 0.3 * (1 - te)))
      // a deck of altocumulus streaks drifting from the west (CLOUDS=0 to bake it clear): on
      // a plane overhead, so they crowd into bands toward the horizon; their undersides lit
      // pink and orange by the sun below the deck, the far side of each puff in lavender shade
      if (process.env.CLOUDS !== '0') {
        const yy = Math.max(y, 0.025), px = x / yy * 0.35, pz = z / yy * 0.35
        const d = cloudFbm(px * 2.2, pz * 6)
        let cov = Math.min(1, Math.max(0, (d - 0.42) * 3.5)) * sstep(0.008, 0.05, y)
        const rim = Math.min(1, Math.max(0, (cloudFbm(px * 2.2 + 0.05, pz * 6 + 0.04) - d) * 6 + 0.5))   // the side toward the light
        const cl2 = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
        const litC = lerp3([1.0, 0.62, 0.55], [1.0, 0.55, 0.28], tw).map(v => v * cl2 * (1.25 + 0.9 * rim))
        const shadeC = [0.5, 0.46, 0.62].map(v => v * cl2 * 0.62)   // darker lavender bases
        const cc2 = lerp3(shadeC, litC, 0.35 + 0.65 * rim)
        c = lerp3(c, cc2, cov * 0.9)
      }
    }
    const below = sstep(0.0, -0.04, y)
    c = c.map((v, k) => v + ([0.05, 0.075, 0.095][k] - v) * below)
    return EVE_GAIN === 1 ? c : c.map(v => v * EVE_GAIN)
  }
}
const W = 1024, H = 512, S = 3
const o = new Uint8Array(12 + W * H * 4)
o.set([75, 67, 83, 75]); const dv = new DataView(o.buffer); dv.setUint32(4, W, true); dv.setUint32(8, H, true)
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  let r = 0, g = 0, bl = 0
  for (let sy = 0; sy < S; sy++) for (let sx = 0; sx < S; sx++) {
    const a = ((x + (sx + 0.5) / S) / W - 0.5) * 2 * Math.PI
    const e = (0.5 - (y + (sy + 0.5) / S) / H) * Math.PI
    const c = skyFn(Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a))
    r += c[0]; g += c[1]; bl += c[2]
  }
  r /= S * S; g /= S * S; bl /= S * S
  const m = Math.max(r, g, bl), i = 12 + (y * W + x) * 4
  if (m < 1e-32) { o[i] = o[i + 1] = o[i + 2] = o[i + 3] = 0; continue }
  const ex = Math.ceil(Math.log2(m) + 1e-9), s = 256 / Math.pow(2, ex)
  o[i] = Math.min(255, Math.floor(r * s)); o[i + 1] = Math.min(255, Math.floor(g * s)); o[i + 2] = Math.min(255, Math.floor(bl * s)); o[i + 3] = ex + 128
}
// Sun at the ground for this sky: the evening sun (SUN_COLOR * SUN_INTENSITY) is the light that
// is left after its path through the atmosphere; other times get the same light above it.
function transmit(d) {
  const L = 64, ls = rayExit(4, d.x, Math.max(d.y, 0.0), d.z), dl = ls / L
  let r = 0, m = 0, oz = 0
  for (let j = 0; j < L; j++) {
    const t = (j + 0.5) * dl, qx = d.x * t, qy = RE + 4 + d.y * t, qz = d.z * t
    const h = Math.hypot(qx, qy, qz) - RE
    r += Math.exp(-h / HR) * dl; m += Math.exp(-h / HM) * dl; oz += ozone(h) * dl
  }
  return [0, 1, 2].map(k => Math.exp(-(BR[k] * r + BM * 1.1 * m + BO[k] * oz)))
}
const t0 = transmit(SUNSET), t1 = transmit(TARGET)
// The evening colour is graded, not physical: carry over the brightness ratio only and give
// a high sun a near-white colour.
const Y = t => 0.2126 * t[0] + 0.7152 * t[1] + 0.0722 * t[2]
const col = DAY ? [1.0, 0.93, 0.83] : [1.0, 0.68, 0.38]   // midday: a warm winter sun (photo); dusk: gold
const sunRad = col.map(c => 7.5 * 0.777 * c / Y(col) * (DAY ? Y(t1) / Y(t0) * +(process.env.SUN_GAIN ?? 1) : 1.2 * EVE_SUN))   // dusk a little stronger: the gold band on the upper fronts
const trailer = new DataView(new ArrayBuffer(28))
;[83, 85, 78, 48].forEach((c, i) => trailer.setUint8(i, c))   // 'SUN0'
;[TARGET.x, TARGET.y, TARGET.z, ...sunRad].forEach((v, i) => trailer.setFloat32(4 + i * 4, v, true))
console.log('sun', TARGET.toArray().map(v => v.toFixed(3)).join(','), 'radiance', sunRad.map(v => v.toFixed(2)).join(','))
mkdirSync(dirname(out), { recursive: true })
writeFileSync(out, Buffer.concat([Buffer.from(o), Buffer.from(trailer.buffer)]))
console.log(ATMOS ? 'atmos+' + name : name, pw + 'x' + ph, '->', W + 'x' + H, out)
