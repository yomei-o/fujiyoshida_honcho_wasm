// The shop rows along both sides of 本町通り: two- and three-storey fronts, a shop at street
// level (glass or a shutter), a fascia sign, a striped canvas awning over the pavement with red
// paper lanterns (chochin) hanging from it, and projecting vertical signs on the upper floors.
// Shop names are generic trade names, not those of real shops.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { M, paint, surface, canvasTexture, uvMetres } from './materials.js'
import { FRONT_X, ROAD_HALF, STREET, streetY, CROSS } from './world.js'
import { rnd3, pick3, kanbanFacades, valanceTexture, paintedShutter, norenTexture, NOREN_WORDS, enamelSign, ENAMEL_WORDS, litBoxTexture, LIT_WORDS, barberPole, bucket, glassDoorFront } from './showa.js'

let seed = 7
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
const pick = a => a[Math.floor(rnd() * a.length)]

// Upper-floor facade designs: 8 m wide, 6 m (two floors) tall, white so the material colour
// tints the wall; windows, sills and siding drawn in.
// Lit windows for the window-grid designs 0-5: the rooms upstairs where people live, a warm
// glow through the curtains at dusk (emissive maps over the same layout).
const litWindows = []
function facadeTextures() {
  const designs = []
  for (let d = 0; d < 6; d++) {
    const rects = []
    const t = canvasTexture(512, 384, (c, w, h) => {
      c.fillStyle = '#ffffff'; c.fillRect(0, 0, w, h)
      if (d % 3 === 1) {   // horizontal siding
        for (let y = 0; y < h; y += 10) { c.fillStyle = 'rgba(0,0,0,.07)'; c.fillRect(0, y, w, 2) }
      }
      if (d % 3 === 2) {   // tiled cladding
        for (let y = 0; y < h; y += 16) for (let x = 0; x < w; x += 32) { c.strokeStyle = 'rgba(0,0,0,.06)'; c.strokeRect(x + (y / 16 % 2) * 16, y, 32, 16) }
      }
      const floors = 2, fh = h / floors
      // the wall itself is not one flat colour: soft blotches of wear and old repaint, panel
      // joints (siding sheets / precast panels) and the floor line of each storey
      for (let i = 0; i < 40; i++) {
        const r = 30 + rnd() * 90, x0 = rnd() * w, y0 = rnd() * h, light = rnd() < 0.5
        const g = c.createRadialGradient(x0, y0, 0, x0, y0, r)
        g.addColorStop(0, light ? 'rgba(255,255,250,.10)' : 'rgba(70,60,50,.08)'); g.addColorStop(1, 'rgba(0,0,0,0)')
        c.fillStyle = g; c.fillRect(x0 - r, y0 - r, 2 * r, 2 * r)
      }
      if (d % 3 !== 1) { c.fillStyle = 'rgba(0,0,0,.13)'; for (let x = 0; x < w; x += 128) c.fillRect(x, 0, 2, h) }
      for (let f = 1; f < floors; f++) { c.fillStyle = 'rgba(0,0,0,.12)'; c.fillRect(0, f * fh - 4, w, 3); c.fillStyle = 'rgba(255,255,255,.12)'; c.fillRect(0, f * fh - 1, w, 2) }
      for (let f = 0; f < floors; f++) {
        const n = d < 2 ? 2 : d < 4 ? 3 : 1
        const ww = n === 1 ? w * 0.7 : w / n * 0.62, wh = fh * (d % 2 ? 0.45 : 0.55)
        for (let i = 0; i < n; i++) {
          const cx = (i + 0.5) * w / n, x = cx - ww / 2, y = f * fh + fh * 0.22
          rects.push([x, y, ww, wh])
          // rain stains running down from the sill
          const st = c.createLinearGradient(0, y + wh + 8, 0, y + wh + 8 + fh * 0.45)
          st.addColorStop(0, 'rgba(60,55,50,.22)'); st.addColorStop(1, 'rgba(60,55,50,0)')
          c.fillStyle = st; for (let k = 0; k < 5; k++) c.fillRect(x - 6 + rnd() * (ww + 6), y + wh + 8, 3 + rnd() * 8, fh * 0.45)
          c.fillStyle = d % 2 ? 'rgba(175,180,182,1)' : 'rgba(120,118,112,1)'; c.fillRect(x - 5, y - 5, ww + 10, wh + 10)   // aluminium or painted frame
          const g = c.createLinearGradient(0, y, 0, y + wh)
          g.addColorStop(0, '#2b3440'); g.addColorStop(1, '#4b5560')
          c.fillStyle = g; c.fillRect(x, y, ww, wh)
          c.fillStyle = 'rgba(200,200,200,.9)'; c.fillRect(x + ww / 2 - 2, y, 4, wh)      // sash
          if (rnd() < 0.5) { c.fillStyle = 'rgba(225,220,205,.85)'; c.fillRect(x + 3, y + 3, ww * 0.45, wh - 6) } // curtain
          c.fillStyle = 'rgba(90,90,90,1)'; c.fillRect(x - 10, y + wh + 5, ww + 20, 6)     // sill
          if (d === 4 || d === 1) { c.fillStyle = 'rgba(60,60,60,.9)'; for (let k = 0; k < ww + 16; k += 9) c.fillRect(x - 8 + k, y + wh - 18, 2, 24); c.fillRect(x - 8, y + wh - 20, ww + 16, 3) } // railing
        }
      }
      for (let i = 0; i < 600; i++) { c.fillStyle = `rgba(60,50,40,${rnd() * 0.05})`; c.fillRect(rnd() * w, rnd() * h, 3, 6) }
      c.fillStyle = 'rgba(0,0,0,.18)'; for (let x = 0; x < w; x++) c.fillRect(x, h - 1 - rnd() * 6, 1, 8) // grime at the foot
    })
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    designs.push(t)
    // one or two of the windows lit: warm through a curtain, brighter in the middle, the sash dark
    const e = canvasTexture(512, 384, (c, w, h) => {
      c.fillStyle = '#000'; c.fillRect(0, 0, w, h)
      const on = rects.filter(() => rnd() < 0.45)
      if (!on.length) on.push(rects[Math.floor(rnd() * rects.length)])
      for (const [x, y, ww, wh] of on) {
        const g = c.createRadialGradient(x + ww / 2, y + wh / 2, 4, x + ww / 2, y + wh / 2, Math.max(ww, wh) * 0.7)
        const warm = rnd() < 0.85
        g.addColorStop(0, warm ? '#ffc47a' : '#dfe8f4'); g.addColorStop(1, warm ? '#6a3a14' : '#5a6878')
        c.fillStyle = g; c.fillRect(x, y, ww, wh)
        // curtain folds
        for (let k = x; k < x + ww; k += 7) { c.fillStyle = `rgba(0,0,0,${0.12 + rnd() * 0.12})`; c.fillRect(k, y, 3, wh) }
        c.fillStyle = '#000'; c.fillRect(x + ww / 2 - 2, y, 4, wh)
      }
    })
    e.wrapS = e.wrapT = THREE.RepeatWrapping
    litWindows.push(e)
  }
  // 6-8: 看板建築 (the whole upper front a flat board with the shop's name; tinted by the wall
  // colour, so drawn light), 9: small square mosaic tiles, 10: corrugated metal siding,
  // 11: dark wooden boards with lattice windows (these three carry their own colour)
  for (const name of ['山 田 商 店', '丸 一 屋', '中 村 呉 服 店']) {
    designs.push(canvasTexture(512, 384, (c, w, h) => {
      c.fillStyle = '#f4f2ec'; c.fillRect(0, 0, w, h)
      c.strokeStyle = 'rgba(0,0,0,.25)'; c.lineWidth = 8; c.strokeRect(20, 30, w - 40, h * 0.42)
      c.fillStyle = 'rgba(40,40,40,.85)'; c.font = 'bold 74px "Hiragino Mincho ProN", serif'; c.textAlign = 'center'; c.textBaseline = 'middle'
      c.fillText(name, w / 2, 30 + h * 0.21)
      for (let i = 0; i < 3; i++) { c.fillStyle = '#3a4048'; c.fillRect(40 + i * 160, h * 0.6, 110, h * 0.26); c.fillStyle = '#c8c8c0'; c.fillRect(93 + i * 160, h * 0.6, 4, h * 0.26) }
      for (let i = 0; i < 400; i++) { c.fillStyle = `rgba(60,50,40,${rnd() * 0.06})`; c.fillRect(rnd() * w, rnd() * h, 3, 8) }
    }))
  }
  designs.push(canvasTexture(512, 384, (c, w, h) => {   // mosaic tiles
    for (let y = 0; y < h; y += 8) for (let x = 0; x < w; x += 8) { const v = 200 + rnd() * 30; c.fillStyle = `rgb(${v - 30 | 0},${v - 5 | 0},${v + 15 | 0})`; c.fillRect(x, y, 7, 7) }
    for (let f = 0; f < 2; f++) for (let i = 0; i < 2; i++) {
      const x = 60 + i * 240, y = 30 + f * 192
      c.fillStyle = '#2d3640'; c.beginPath(); c.moveTo(x, y + 140); c.lineTo(x, y + 50); c.arc(x + 75, y + 50, 75, Math.PI, 0); c.lineTo(x + 150, y + 140); c.fill()   // arched window
      c.fillStyle = '#c8ccce'; c.fillRect(x + 73, y, 4, 140)
    }
  }))
  designs.push(canvasTexture(512, 384, (c, w, h) => {   // corrugated siding
    for (let x = 0; x < w; x += 10) { const g = c.createLinearGradient(x, 0, x + 10, 0); g.addColorStop(0, '#7f8a8c'); g.addColorStop(0.5, '#b4bcbd'); g.addColorStop(1, '#7f8a8c'); c.fillStyle = g; c.fillRect(x, 0, 10, h) }
    for (let i = 0; i < 60; i++) { c.fillStyle = `rgba(120,70,40,${rnd() * 0.25})`; c.fillRect(rnd() * w, rnd() * h, 4, 20 + rnd() * 40) }   // rust streaks
    for (const x of [70, 330]) { c.fillStyle = '#e8e6de'; c.fillRect(x - 6, 90, 132, 112); c.fillStyle = '#323a42'; c.fillRect(x, 96, 120, 100) }
  }))
  designs.push(canvasTexture(512, 384, (c, w, h) => {   // dark wooden boards, lattice windows
    for (let y = 0; y < h; y += 16) { c.fillStyle = `rgb(${70 + rnd() * 16 | 0},${50 + rnd() * 10 | 0},${36 | 0})`; c.fillRect(0, y, w, 15) }
    for (const x of [60, 300]) {
      c.fillStyle = '#2a1e16'; c.fillRect(x, 90, 150, 120)
      c.fillStyle = '#8a6a48'; for (let k = 0; k < 150; k += 14) c.fillRect(x + k, 90, 4, 120); for (let k = 0; k < 120; k += 30) c.fillRect(x, 90 + k, 150, 4)
    }
  }))
  designs.slice(6).forEach(t => { t.wrapS = t.wrapT = THREE.RepeatWrapping })
  return designs
}
// Street-level fronts: 4 m wide, 2.7 m tall. 0-3 lit shops seen through the glass (a dim warm
// interior under a ceiling strip light, muted goods on shelves and tables, posters and
// stickers on the glass, the sky reflected in its upper part, light aluminium frames);
// 4-5 roller shutters (grey, faded green); 6 a house front with frosted sliding doors;
// 7 a traditional wooden lattice front.
function shopfrontTextures() {
  const out = []
  for (let d = 0; d < 8; d++) {
    const t = canvasTexture(512, 346, (c, w, h) => {
      const R = rnd
      if (d === 4 || d === 5) {   // shutter, closed
        c.fillStyle = d === 4 ? '#8d9396' : '#6f8a7a'; c.fillRect(0, 0, w, h)
        for (let y = 0; y < h; y += 7) { c.fillStyle = 'rgba(0,0,0,.2)'; c.fillRect(0, y, w, 2); c.fillStyle = 'rgba(255,255,255,.1)'; c.fillRect(0, y + 3, w, 1) }
        c.fillStyle = '#3c3f41'; c.fillRect(0, 0, w, 22); c.fillRect(0, 0, 10, h); c.fillRect(w - 10, 0, 10, h)
        const g = c.createLinearGradient(0, h * 0.6, 0, h); g.addColorStop(0, 'rgba(40,30,20,0)'); g.addColorStop(1, 'rgba(40,30,20,.35)')
        c.fillStyle = g; c.fillRect(0, 0, w, h)
        if (R() < 0.6) { c.fillStyle = '#f2efe6'; c.fillRect(w * 0.6, h * 0.35, 70, 90); c.fillStyle = '#333'; for (let i = 0; i < 5; i++) c.fillRect(w * 0.6 + 10, h * 0.35 + 14 + i * 14, 50, 3) }   // notice
        return
      }
      if (d === 6) {   // frosted sliding doors of a house front
        c.fillStyle = '#c9c7bf'; c.fillRect(0, 0, w, h)
        for (let i = 0; i < 4; i++) {
          const x = i * w / 4
          const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#e6e8e6'); g.addColorStop(1, '#bfc2c0')
          c.fillStyle = g; c.fillRect(x + 10, 16, w / 4 - 20, h - 40)
          c.fillStyle = '#9ea2a3'; c.fillRect(x, 0, 10, h); c.fillRect(x + w / 4 - 10, 0, 10, h)
          c.fillRect(x, h * 0.5, w / 4, 6)
        }
        c.fillStyle = '#8a8e8f'; c.fillRect(0, 0, w, 16); c.fillRect(0, h - 24, w, 24)
        return
      }
      if (d === 7) {   // wooden lattice (koshi) front
        c.fillStyle = '#2a1d14'; c.fillRect(0, 0, w, h)
        for (let x = 0; x < w; x += 12) { c.fillStyle = `rgb(${92 + R() * 20 | 0},${64 + R() * 12 | 0},${42 | 0})`; c.fillRect(x, 0, 7, h) }
        c.fillStyle = '#4a3324'; c.fillRect(0, 0, w, 18); c.fillRect(0, h * 0.45, w, 10); c.fillRect(0, h - 20, w, 20)
        c.fillStyle = 'rgba(255,200,130,.25)'; c.fillRect(w * 0.62, 18, w * 0.3, h - 38)   // a lit doorway behind
        return
      }
      // lit interior: dim and warm, brighter near the ceiling light
      const g = c.createLinearGradient(0, 0, 0, h)
      g.addColorStop(0, '#6a5640'); g.addColorStop(0.35, '#3e3024'); g.addColorStop(1, '#1e1610')
      c.fillStyle = g; c.fillRect(0, 0, w, h)
      c.fillStyle = '#fff6e0'; c.fillRect(w * 0.08, 22, w * 0.84, 5)                         // strip light
      const glow = c.createRadialGradient(w / 2, 26, 4, w / 2, 26, w * 0.5)
      glow.addColorStop(0, 'rgba(255,230,180,.35)'); glow.addColorStop(1, 'rgba(255,230,180,0)')
      c.fillStyle = glow; c.fillRect(0, 0, w, h)
      // shelves along the back and a display table in front: muted goods
      for (let y = 70; y < h * 0.62; y += 46) {
        c.fillStyle = 'rgba(30,22,16,.9)'; c.fillRect(0, y + 34, w, 4)
        for (let x = 4; x < w - 4; x += 6 + R() * 14) {
          const gw = 5 + R() * 12, gh = 10 + R() * 22
          c.fillStyle = `hsl(${R() * 360},${5 + R() * 13}%,${20 + R() * 22}%)`   // muted (they glowed garish by day and at dusk)
          c.fillRect(x, y + 34 - gh, gw, gh)
        }
      }
      c.fillStyle = '#2a1e16'; c.fillRect(w * 0.08, h * 0.7, w * 0.5, h * 0.3)
      for (let x = w * 0.1; x < w * 0.56; x += 10 + R() * 10) { c.fillStyle = `hsl(${R() * 360},${6 + R() * 15}%,${30 + R() * 20}%)`; c.fillRect(x, h * 0.66, 8, h * 0.04 + 4) }
      // the sky and the street reflected in the upper glass
      const r = c.createLinearGradient(0, 0, 0, h * 0.55)
      r.addColorStop(0, 'rgba(190,205,225,.45)'); r.addColorStop(1, 'rgba(190,205,225,0)')
      c.fillStyle = r; c.fillRect(0, 0, w, h)
      // posters and stickers on the glass
      for (let i = 0, n = 1 + Math.floor(R() * 4); i < n; i++) {
        c.fillStyle = `hsl(${R() * 360},${30 + R() * 40}%,${55 + R() * 30}%)`
        c.fillRect(12 + R() * (w - 80), h * (0.25 + R() * 0.3), 28 + R() * 30, 36 + R() * 30)
      }
      // light aluminium frames: mullions and a sliding door
      c.fillStyle = '#b4b8ba'
      for (const x of [0, w * 0.33, w * 0.66, w - 8]) c.fillRect(x, 0, 8, h)
      c.fillRect(0, 0, w, 12); c.fillRect(0, h - 12, w, 12); c.fillRect(0, h * 0.78, w, 4)
      if (d % 2 === 0) {   // noren over the doorway
        const col = ['#1e2f5c', '#6b1d1a', '#2b4a2a'][d % 3]
        c.fillStyle = col
        for (let i = 0; i < 4; i++) c.fillRect(w * 0.66 + 8 + i * (w * 0.33 - 16) / 4, 12, (w * 0.33 - 16) / 4 - 3, h * 0.3)
      }
    })
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    out.push(t)
  }
  return out
}
const TRADES = ['時計 眼鏡', '薬局', '呉服', '洋品店', '菓子舗', '酒店', '食堂', '写真館', '金物店', 'はきもの', '茶舗', '文具', '化粧品', '寝具']
// Walls: rendered concrete/mortar with its pores, patches and stains (a Poly Haven scan) tinted
// to the building's colour, not a flat paint; rain streaks and grime on top
function wallMat(c) {
  const m = surface('concrete_wall_008', { tile: 3, weather: { streaks: 0.4, grime: 0.28 }, name: 'wall' })
  // (the scan is a khaki concrete: take its tint back out so the wall colour reads true)
  const k = new THREE.Color(c).lerp(new THREE.Color(0xc8c8c8), 0.25)
  // and lift it: the photo's walls are light cream and pale grey (they read brown and dark here)
  m.color.setRGB(k.r * 1.75, k.g * 1.9, k.b * 2.85)   // (the scan averages sRGB 141,133,112: linear blue is 0.6 of red)
  return m
}
const memo = new Map()
const cached = (key, make) => { if (!memo.has(key)) memo.set(key, make()); return memo.get(key) }
function signTexture(text, bg, fg) {
  const t = canvasTexture(512, 96, (c, w, h) => {
    c.fillStyle = bg; c.fillRect(0, 0, w, h)
    c.strokeStyle = 'rgba(0,0,0,.25)'; c.lineWidth = 6; c.strokeRect(3, 3, w - 6, h - 6)
    c.fillStyle = fg; c.font = 'bold 60px "Hiragino Mincho ProN", "Yu Mincho", serif'
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, w / 2, h / 2 + 3)
  })
  return t
}
function verticalSignTexture(text, bg, fg) {
  return canvasTexture(96, 384, (c, w, h) => {
    c.fillStyle = bg; c.fillRect(0, 0, w, h)
    c.strokeStyle = 'rgba(0,0,0,.3)'; c.lineWidth = 5; c.strokeRect(3, 3, w - 6, h - 6)
    c.fillStyle = fg; c.font = 'bold 62px "Hiragino Mincho ProN", "Yu Mincho", serif'
    c.textAlign = 'center'; c.textBaseline = 'middle'
    const chars = [...text.replace(/ /g, '')]
    chars.forEach((ch, i) => c.fillText(ch, w / 2, (i + 0.5) * h / chars.length))
    // years of weather (photo: the boards are worn): the paint faded and chalky toward the top,
    // rust bleeding from the bolts and the frame, dirt streaks running down, a grimy foot
    const fade = c.createLinearGradient(0, 0, 0, h)
    fade.addColorStop(0, `rgba(240,236,226,${0.15 + rnd() * 0.2})`); fade.addColorStop(1, 'rgba(240,236,226,0)')
    c.fillStyle = fade; c.fillRect(0, 0, w, h)
    for (const [bx, by] of [[10, 10], [w - 10, 10], [10, h - 10], [w - 10, h - 10]]) {
      const g = c.createLinearGradient(0, by, 0, by + 60 + rnd() * 80)
      g.addColorStop(0, 'rgba(120,60,25,.55)'); g.addColorStop(1, 'rgba(120,60,25,0)')
      c.fillStyle = g; c.fillRect(bx - 2, by, 4 + rnd() * 3, 60 + rnd() * 80)
    }
    for (let i = 0; i < 18; i++) { c.fillStyle = `rgba(60,50,40,${0.05 + rnd() * 0.1})`; c.fillRect(rnd() * w, rnd() * h * 0.6, 1 + rnd() * 3, 30 + rnd() * 120) }
    const foot = c.createLinearGradient(0, h * 0.75, 0, h); foot.addColorStop(0, 'rgba(50,40,30,0)'); foot.addColorStop(1, 'rgba(50,40,30,.35)')
    c.fillStyle = foot; c.fillRect(0, h * 0.75, w, h * 0.25)
  })
}
function stripeTexture(a, b) {
  const t = canvasTexture(128, 64, (c, w, h) => {
    for (let x = 0; x < w; x += 32) { c.fillStyle = (x / 32) % 2 ? b : a; c.fillRect(x, 0, 32, h) }
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(0,0,0,.12)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(0, 0, w, h)
    for (let i = 0; i < 300; i++) { c.fillStyle = `rgba(40,30,20,${rnd() * 0.08})`; c.fillRect(rnd() * w, rnd() * h, 2, 2) }
  })
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  return t
}

// A second random stream for the detail added later (end walls, wall equipment), so adding it
// does not reshuffle the street laid out with rnd() above.
let seed2 = 1234567
const pick2 = a => a[Math.floor(rnd2() * a.length)]
const rnd2 = () => ((seed2 = (seed2 * 48271) % 2147483647) - 1) / 2147483646
// End walls (the sides of the boxes, seen down the street wherever a building stands taller
// than its neighbour): 16 m deep x 6 m (two floors) per tile, 64 px/m, u from the street front.
// Photo: these are not blank. A tiled side with a column of windows near the front, plain
// mortar with a few small frosted windows (bath, stairs) and vent hoods, corrugated sheet
// cladding with rust runs, horizontal siding. 0 and 3 are white (the wall colour tints them).
const sideLit = []
function sideTextures() {
  const out = []
  const W = 1024, Hh = 384, m = 64
  for (let d = 0; d < 4; d++) {
    const wins = []   // [x, y, w, h] px
    // window layout: each floor (192 px) gets windows at a few positions along the depth;
    // the front column (1-3 m back) is the most common (stairs, front rooms)
    for (let f = 0; f < 2; f++) {
      const fy = f * 192
      const cols = d === 2 ? [2.2, 6 + rnd2() * 2, 10.5 + rnd2() * 3] : d === 1 ? [1.2, 2.6, 5, 7.5, 9.8, 12.6] : [1.3, 3.9 + rnd2(), 6.6 + rnd2(), 9.3 + rnd2(), 12.2 + rnd2() * 2]
      for (const cx of cols) {
        if (d !== 1 && cx > 3 && rnd2() < 0.25) continue
        const small = cx > 4 && d !== 1 && rnd2() < 0.5
        const ww = (small ? 0.6 : 0.9 + rnd2() * 0.5) * m, wh = (small ? 0.75 : 1.1) * m
        wins.push([cx * m, fy + (small ? 0.5 : 0.75) * m, ww, wh, small])
      }
    }
    const t = canvasTexture(W, Hh, (c, w, h) => {
      if (d === 0) {          // mortar, painted
        c.fillStyle = '#ffffff'; c.fillRect(0, 0, w, h)
        for (let i = 0; i < 70; i++) {
          const r = 40 + rnd2() * 120, x0 = rnd2() * w, y0 = rnd2() * h, light = rnd2() < 0.5
          const g = c.createRadialGradient(x0, y0, 0, x0, y0, r)
          g.addColorStop(0, light ? 'rgba(255,255,250,.12)' : 'rgba(70,60,50,.10)'); g.addColorStop(1, 'rgba(0,0,0,0)')
          c.fillStyle = g; c.fillRect(x0 - r, y0 - r, 2 * r, 2 * r)
        }
        c.fillStyle = 'rgba(0,0,0,.10)'; c.fillRect(0, 190, w, 3)   // floor line (cracked render)
      } else if (d === 1) {   // small square tiles, beige-white
        c.fillStyle = '#d8d2c4'; c.fillRect(0, 0, w, h)
        for (let y = 0; y < h; y += 8) for (let x = 0; x < w; x += 8) { const v = 214 + rnd2() * 22; c.fillStyle = `rgb(${v | 0},${v - 6 | 0},${v - 18 | 0})`; c.fillRect(x, y, 7, 7) }
      } else if (d === 2) {   // corrugated sheet, silver-grey, rust
        for (let x = 0; x < w; x += 8) { const g = c.createLinearGradient(x, 0, x + 8, 0); g.addColorStop(0, '#80888a'); g.addColorStop(0.5, '#aab1b2'); g.addColorStop(1, '#80888a'); c.fillStyle = g; c.fillRect(x, 0, 8, h) }
        for (let y = 0; y < h; y += 120) { c.fillStyle = 'rgba(0,0,0,.18)'; c.fillRect(0, y, w, 2) }   // sheet laps
        for (let i = 0; i < 120; i++) { c.fillStyle = `rgba(120,70,40,${rnd2() * 0.3})`; c.fillRect(rnd2() * w, rnd2() * h, 3 + rnd2() * 4, 20 + rnd2() * 60) }
      } else {                // horizontal siding, cream (tinted)
        c.fillStyle = '#ffffff'; c.fillRect(0, 0, w, h)
        for (let y = 0; y < h; y += 12) { c.fillStyle = 'rgba(0,0,0,.08)'; c.fillRect(0, y, w, 2); c.fillStyle = 'rgba(255,255,255,.2)'; c.fillRect(0, y + 2, w, 1) }
        for (let x = 0; x < w; x += 230) { c.fillStyle = 'rgba(0,0,0,.08)'; c.fillRect(x, 0, 3, h) }
      }
      for (const [x, y, ww, wh, small] of wins) {
        // rain stain under the sill, frame, glass (frosted on the small ones), sash, sill
        const st = c.createLinearGradient(0, y + wh, 0, y + wh + 70)
        st.addColorStop(0, 'rgba(60,55,50,.25)'); st.addColorStop(1, 'rgba(60,55,50,0)')
        c.fillStyle = st; c.fillRect(x - 4, y + wh, ww + 8, 70)
        c.fillStyle = '#b8bcbd'; c.fillRect(x - 4, y - 4, ww + 8, wh + 8)
        const g = c.createLinearGradient(0, y, 0, y + wh)
        if (small) { g.addColorStop(0, '#a8b0b4'); g.addColorStop(1, '#8a9296') } else { g.addColorStop(0, '#2b3440'); g.addColorStop(1, '#4b5560') }
        c.fillStyle = g; c.fillRect(x, y, ww, wh)
        if (!small && rnd2() < 0.6) { c.fillStyle = 'rgba(225,220,205,.85)'; c.fillRect(x + 3, y + 3, ww * (0.3 + rnd2() * 0.3), wh - 6) }
        c.fillStyle = '#c8c8c8'; c.fillRect(x + ww / 2 - 2, y, 4, wh)
        if (small) { c.fillStyle = '#9a9a96'; c.fillRect(x - 2, y - 14, ww + 4, 10) }      // little hood
        c.fillStyle = '#7a7a78'; c.fillRect(x - 6, y + wh + 3, ww + 12, 5)
        // a grille on some of the small ones (bathroom)
        if (small && rnd2() < 0.5) { c.fillStyle = 'rgba(70,70,70,.8)'; for (let k = 4; k < ww; k += 8) c.fillRect(x + k, y, 2, wh) }
      }
      // vent hoods (kitchen, bath): small grey squares with a dark slot
      for (let i = 0; i < 3; i++) {
        const x = (3.5 + rnd2() * 11) * m, y = (rnd2() < 0.5 ? 0 : 192) + 30 + rnd2() * 40
        c.fillStyle = '#9c9c98'; c.fillRect(x, y, 16, 16); c.fillStyle = '#3a3a38'; c.fillRect(x + 3, y + 11, 10, 3)
      }
      // weathering: streaks from the top, grime at the foot
      for (let i = 0; i < 40; i++) { c.fillStyle = `rgba(60,50,40,${0.03 + rnd2() * 0.06})`; c.fillRect(rnd2() * w, rnd2() * h * 0.5, 2 + rnd2() * 4, 40 + rnd2() * 150) }
    })
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    out.push(t)
    const e = canvasTexture(W / 2, Hh / 2, (c, w, h) => {
      c.fillStyle = '#000'; c.fillRect(0, 0, w, h)
      for (const [x, y, ww, wh, small] of wins) {
        if (rnd2() < 0.5) continue
        c.fillStyle = small ? '#c8d0d0' : (rnd2() < 0.85 ? '#ffbe70' : '#d8e4f0')
        c.fillRect(x / 2, y / 2, ww / 2, wh / 2)
        c.fillStyle = '#000'; c.fillRect(x / 2 + ww / 4 - 1, y / 2, 2, wh / 2)
      }
    })
    e.wrapS = e.wrapT = THREE.RepeatWrapping
    sideLit.push(e)
  }
  return out
}

function quad(a, b, c, d, uv) {   // a b c d counter-clockwise seen from the front
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...d], 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv ?? [0, 0, 1, 0, 1, 1, 0, 1], 2))
  g.setIndex([0, 1, 2, 0, 2, 3]); g.computeVertexNormals()
  return g
}

export function buildShops() {
  const group = new THREE.Group()
  group.name = 'shops'
  const facades = facadeTextures()
  const kanban = kanbanFacades()
  // the Showa additions (scene/showa.js): materials made on first use, a few variants each
  const kanbanMat = k => cached('kanban' + k, () => {
    const m = new THREE.MeshStandardMaterial({ map: kanban[k], roughness: k === 0 ? 0.55 : 0.85, metalness: k === 0 ? 0.25 : 0, name: 'kanban' })
    m.userData.weather = { streaks: 0.5, grime: 0.35 }
    return m
  })
  const kanbanTrim = [0x6f8c7a, 0xd8d0bc, 0x6a3a2c].map((c, k) => paint(c, { rough: 0.7, metal: k === 0 ? 0.3 : 0, name: 'kanbanCornice', weather: { streaks: 0.5, grime: 0.4 } }))
  const valanceMats = [], shutterMats = [], norenMats = [], enamelMats = [], litMats = [], doorMats = []
  const variant = (list, n, make) => { if (list.length < n) list.push(make()); return list[Math.floor(rnd3() * list.length)] }
  // photo: cream, beige and off-white siding and tiles, some grey, few dark or blue walls
  const wallColors = [0xe8e2d4, 0xf0ebe0, 0xdcd2bc, 0xe6e2da, 0xd0c8b8, 0xc8ccd0, 0xf2eee6, 0xdcd0ba, 0xb4aca0, 0xbfc6c8, 0x7a6858, 0xf4f1ea, 0xc2d0cc, 0xd8c8a8, 0xc4ccd8]   // cream, white tile, pale grey, beige, a few pale blue/green, one dark (photo)
  // photo: mostly faded red-and-white canvas, now and then yellow
  // photo: faded red-and-white canvas all along (sun-bleached, the reds gone pinkish)
  const stripes = [['#f0eadc', '#c4504a'], ['#f2ece0', '#b84a48'], ['#ece6d4', '#c25a4e'], ['#efe8d8', '#cc6458']].map(([a, b]) => stripeTexture(a, b))
  const shutter = paint(0x8f9497, { rough: 0.5, metal: 0.4, name: 'shutter', weather: { grime: 0.4 } })
  const fronts = shopfrontTextures()
  const frontMats = fronts.map((t, i) => {
    const m = i >= 4
      ? new THREE.MeshStandardMaterial({ map: t, roughness: i < 6 ? 0.5 : 0.7, metalness: i < 6 ? 0.3 : 0, name: i < 6 ? 'shutter' : 'housefront' })
      : new THREE.MeshStandardMaterial({ map: t, color: 0x3a3028, emissive: 0xffe2b8, emissiveMap: t, emissiveIntensity: 1.3, roughness: 0.15, name: 'shopfront' })
    m.userData.weather = { grime: 0.4 }
    return m
  })
  const planter = paint(0x6b5a4a, { rough: 0.8, name: 'planter' })
  const leaves = new THREE.MeshStandardMaterial({ color: 0x2f5a26, roughness: 0.8, name: 'leaves' })
  const blossom = new THREE.MeshStandardMaterial({ color: 0xe89ab8, roughness: 0.8, name: 'blossom' })
  const lantern = new THREE.MeshStandardMaterial({ color: 0x8a1a12, emissive: 0xff3a14, emissiveIntensity: 4.5, roughness: 0.6, name: 'chochin' })
  // photo: most of the arcade lanterns are white paper globes, lit warm at dusk
  // paper over bamboo ribs: brightest round the middle, dimmer toward the caps, thin dark ribs
  const globeTex = canvasTexture(32, 128, (c, w, h) => {
    for (let y = 0; y < h; y++) {
      const v = y / (h - 1), k = Math.pow(Math.sin(v * Math.PI), 0.8)
      const r = 120 + 135 * k, g = 70 + 140 * k, b = 40 + 120 * k
      c.fillStyle = `rgb(${r | 0},${g | 0},${b | 0})`; c.fillRect(0, y, w, 1)
    }
    c.fillStyle = 'rgba(60,35,10,.35)'
    for (let y = 6; y < h; y += 9) c.fillRect(0, y, w, 1)
  })
  const paperTex = canvasTexture(32, 128, (c, w, h) => {   // the paper by day: white, faint ribs
    c.fillStyle = '#d6d1c6'; c.fillRect(0, 0, w, h); c.fillStyle = 'rgba(120,100,70,.18)'
    for (let y = 6; y < h; y += 9) c.fillRect(0, y, w, 1)
  })
  const globe = new THREE.MeshStandardMaterial({ map: paperTex, color: 0xffffff, emissive: 0xffffff, emissiveMap: globeTex, emissiveIntensity: 3.2, roughness: 0.7, name: 'globeLantern' })
  // small (photo: ~30 cm, most of them up under the canvas, not hanging out over the pavement)
  const globeGeo = new THREE.SphereGeometry(0.15, 14, 10).scale(1, 0.95, 1)
  const lanternCap = paint(0x1a1a1a, { rough: 0.6, name: 'lanternCap' })
  const frame = paint(0x55504a, { rough: 0.6, metal: 0.3, name: 'awningFrame' })
  // each run of arcade was put up and repainted by its own shop: posts in a few browns and greys
  const postMs = [0x3a2a20, 0x4a3426, 0x2e2622, 0x55483c, 0x3c3a36].map(c => paint(c, { rough: 0.85, metal: 0, name: 'arcadePost', weather: { grime: 0.3 + rnd() * 0.4, rust: rnd() * 0.4 } }))
  const lanternGeo = new THREE.SphereGeometry(0.15, 12, 8).scale(1, 1.4, 1)
  // pools of warm light on the paving (added on top; off by day: the renderer zeroes
  // 'lightPool' in a midday sky)
  const poolTex = canvasTexture(64, 64, (c, w, h) => {
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32)
    g.addColorStop(0, 'rgba(255,190,120,1)'); g.addColorStop(0.5, 'rgba(160,100,50,.45)'); g.addColorStop(1, 'rgba(0,0,0,0)')
    c.fillStyle = '#000'; c.fillRect(0, 0, w, h); c.fillStyle = g; c.fillRect(0, 0, w, h)
  })
  const poolMats = new Map()
  const pool = (x, y, z, sx, sz, k) => {
    const key = Math.round(k * 20)
    if (!poolMats.has(key)) {
      const m = new THREE.MeshBasicMaterial({ map: poolTex, color: new THREE.Color(k, k, k), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, name: 'lightPool' })
      m.userData.marking = true; poolMats.set(key, m)
    }
    const g = new THREE.PlaneGeometry(sx, sz).rotateX(-Math.PI / 2)
    g.translate(x, y + 0.07, z)
    group.add(new THREE.Mesh(g, poolMats.get(key)))
  }
  const sideTex = sideTextures()
  // both ends of a box from its front xa to its back xb (0.015 m proud), base y0, height H
  const sideMat = wallC => {
    const sd = Math.floor(rnd2() * 4), sl = sd !== 2 && rnd2() < 0.55
    return cached('side' + sd + wallC + (sl ? 'L' : ''), () => {
      const m = new THREE.MeshStandardMaterial({ map: sideTex[sd], color: sd === 0 || sd === 3 ? wallC : 0xffffff, roughness: 0.85, name: 'sideWall' })
      if (sl) { m.emissive.set(0xffffff); m.emissiveMap = sideLit[sd]; m.emissiveIntensity = 1.2 }
      m.userData.weather = { streaks: 0.5, grime: 0.4 }
      return m
    })
  }
  // equipment on an exposed end wall (face at zFace, outward f = ±1) from height `from` up
  // (photo: AC units on brackets with their pipe ducts, a downpipe, meters, a painted sign)
  const wallKit = (xa, xb, zFace, f, y0, from, H) => {
    if (H - from <= 1.6) return
    const acM = cached('ac', () => paint(0xd9d9d2, { rough: 0.6, name: 'acUnit', weather: { grime: 0.5, streaks: 0.4 } }))
    const fanM = cached('acFan', () => paint(0x3a3a38, { rough: 0.7, name: 'acFan' }))
    const pipeM = cached('pipe', () => paint(0x8f8a80, { rough: 0.5, name: 'downpipe' }))
    const ductM = cached('duct', () => paint(0xe4e2da, { rough: 0.6, name: 'pipeDuct', weather: { grime: 0.4 } }))
    const brM = cached('bracket', () => paint(0x5a5a56, { rough: 0.6, metal: 0.5, name: 'bracket', weather: { rust: 0.5 } }))
    const zf = zFace + f * 0.015, sx = Math.sign(xb - xa), D = Math.abs(xb - xa), at = d => xa + sx * d   // d metres back from the front
    const parts = []
    // a downpipe from the roof to the ground near the front corner
    const dp = new THREE.CylinderGeometry(0.045, 0.045, H, 6); dp.translate(at(0.3), y0 + H / 2, zf + f * 0.06)
    group.add(new THREE.Mesh(dp, pipeM))
    // AC outdoor units on wall brackets, a refrigerant duct running from each to the roof
    for (let k = 0, n = 1 + Math.floor(rnd2() * (H - from > 4 ? 3 : 2)); k < n; k++) {
      const ay = y0 + from + 0.6 + rnd2() * (H - from - 1.4), ad = 1.2 + rnd2() * (D - 3)
      const u = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.6, 0.3), acM); u.position.set(at(ad), ay, zf + f * 0.2); group.add(u)
      const fan = new THREE.Mesh(new THREE.CircleGeometry(0.2, 12), fanM); fan.position.set(at(ad) - sx * 0.1, ay, zf + f * 0.352); if (f < 0) fan.rotation.y = Math.PI; group.add(fan)
      const br = new THREE.BoxGeometry(0.9, 0.05, 0.36); br.translate(at(ad), ay - 0.33, zf + f * 0.18); parts.push(br)
      const dh = y0 + H - ay - 0.2, du = new THREE.BoxGeometry(0.1, dh, 0.08); du.translate(at(ad) + sx * 0.5, ay + dh / 2, zf + f * 0.04)
      group.add(new THREE.Mesh(du, ductM))
    }
    // electricity / gas meters on the lowest exposed floor
    if (rnd2() < 0.6) {
      const my = y0 + from + 0.4 + rnd2() * 0.4, md = 0.8 + rnd2() * 1.5
      for (let k = 0; k < 2; k++) { const mb = new THREE.BoxGeometry(0.22, 0.3, 0.14); mb.translate(at(md + k * 0.3), my, zf + f * 0.07); parts.push(mb) }
    }
    if (parts.length) group.add(new THREE.Mesh(mergeGeometries(parts), brM))
    // a painted signboard on the exposed side now and then (generic trade, fictional)
    if (rnd2() < 0.3 && H - from > 2.4) {
      const st = pick2(TRADES)
      const [bb, bf] = pick2([['#f2efe6', '#1e3a7a'], ['#f2efe6', '#9a1e16'], ['#1d3a6a', '#f4f1e8'], ['#f0ead8', '#1b1b1b']])
      const smm = cached('ss' + st + bb, () => {
        const m = new THREE.MeshStandardMaterial({ map: signTexture(st, bb, bf), roughness: 0.6, name: 'sideSign' })
        m.userData.weather = { streaks: 0.5, grime: 0.3 }
        return m
      })
      const L = Math.min(D - 3, 4.5 + rnd2() * 2), sh = Math.min(1.1, L / 5), sd2 = 1.5, syy = y0 + H - sh - 0.5 - rnd2() * 0.6
      const sa = Math.min(at(sd2), at(sd2 + L)), sb2 = Math.max(at(sd2), at(sd2 + L)), sz = zf + f * 0.03
      if (f < 0) group.add(new THREE.Mesh(quad([sb2, syy, sz], [sa, syy, sz], [sa, syy + sh, sz], [sb2, syy + sh, sz]), smm)); else
      group.add(new THREE.Mesh(quad([sa, syy, sz], [sb2, syy, sz], [sb2, syy + sh, sz], [sa, syy + sh, sz]), smm))
    }
  }
  // a vertical quad from (x,z) point p to q, seen from outside when p is on the left
  const wallQuad = (p, q, y0, H, sm, uo = 0) => {
    const L = Math.hypot(q[0] - p[0], q[1] - p[1]), ya = y0 + 0.2, yz = y0 + H, va = 0.2 / 6, vb = H / 6
    group.add(new THREE.Mesh(quad([p[0], ya, p[1]], [q[0], ya, q[1]], [q[0], yz, q[1]], [p[0], yz, p[1]], [uo / 16, va, (uo + L) / 16, va, (uo + L) / 16, vb, uo / 16, vb]), sm))
  }
  const endWalls = (xa, xb, z0, z1, y0, H, wallC, only = 0) => {
    const sm = sideMat(wallC)
    const lo = Math.min(xa, xb), hi = Math.max(xa, xb), uo = rnd2() < 0.5 ? 0 : 8
    const uOf = x => (Math.abs(x - xa) + uo) / 16, ya = y0 + 0.2, yz = y0 + H
    for (const [zz, f] of [[z1, 1], [z0, -1]]) {
      if (only && f !== only) continue
      const a = f > 0 ? lo : hi, b = f > 0 ? hi : lo, ze = zz + f * 0.015
      const va = (ya - y0) / 6, vb = (yz - y0) / 6
      group.add(new THREE.Mesh(quad([a, ya, ze], [b, ya, ze], [b, yz, ze], [a, yz, ze], [uOf(a), va, uOf(b), va, uOf(b), vb, uOf(a), vb]), sm))
    }
  }
  for (const side of [-1, 1]) {
    let z = STREET.z1, prevH = 0
    while (z > STREET.z0) {
      const w = 5 + rnd() * 5, gap = rnd() < 0.04 ? 1 + rnd() * 2 : 0   // (photo: an almost unbroken row)
      let z1 = z - gap, z0 = z1 - w
      // stop at a cross street and carry on beyond it
      const cr = CROSS.find(c => z0 < c.z + c.w / 2 + 0.6 && z1 > c.z - c.w / 2 - 0.6)
      if (cr) {
        const edge = cr.z + cr.w / 2 + 0.6
        if (z1 - edge < 3) { z = cr.z - cr.w / 2 - 0.6; prevH = 0; continue }
        z0 = edge
      }
      const zc = (z0 + z1) / 2
      z = z0
      // now and then a vacant lot: gravel or an asphalt car park, a low block wall at the back,
      // rope on posts along the front, a car-park sign; the neighbours' bare side walls show
      if (rnd() < 0.06 && z1 < STREET.z1 - 120) {
        const y0 = streetY(zc) + 0.15, D = 14 + rnd() * 6, xf = side * FRONT_X, xb = side * (FRONT_X + D)
        const park = rnd() < 0.55
        const gm = park ? cached('lotAsphalt', () => M.asphalt()) : cached('lotGravel', () => M.ballast())
        const gg = new THREE.PlaneGeometry(D, z1 - z0).rotateX(-Math.PI / 2)
        gg.translate((xf + xb) / 2, y0 + 0.01, zc); uvMetres(gg, 'xz')
        group.add(new THREE.Mesh(gg, gm))
        const wallM = cached('blockWall', () => paint(0x9a9890, { rough: 0.9, name: 'blockWall', weather: { grime: 0.5, moss: 0.3, streaks: 0.4 } }))
        const bw = new THREE.BoxGeometry(0.15, 1.6, z1 - z0); bw.translate(xb, y0 + 0.8, zc); uvMetres(bw)
        group.add(new THREE.Mesh(bw, wallM))
        // the next row of houses beyond the lot
        const hH = 6.5 + rnd() * 3, hb = new THREE.BoxGeometry(8, hH, z1 - z0 + 4)
        hb.translate(xb + side * 5, y0 + 3.2, zc); uvMetres(hb)
        const hc = pick2(wallColors)
        group.add(new THREE.Mesh(hb, cached('w' + hc, () => wallMat(hc))))
        // (photo: the houses behind a gap are as detailed as the street fronts) windows on the
        // side facing the street and on both ends
        const hx = xb + side * 0.98, hy0 = y0 + 3.2 - hH / 2, hy1 = hy0 + hH, hz0 = zc - (z1 - z0 + 4) / 2, hz1 = zc + (z1 - z0 + 4) / 2
        const hfi = Math.floor(rnd2() * 6), hu = (hz1 - hz0) / 8, hv = (hy1 - hy0 - 0.3) / 6
        const hm = cached('fa' + hfi + hc, () => {
          const m = new THREE.MeshStandardMaterial({ map: facades[hfi], color: hc, roughness: 0.85, name: 'facade' })
          m.userData.weather = { streaks: 0.6, grime: 0.4 }
          return m
        })
        const hp = side < 0 ? [[hx, hy0 + 0.3, hz1], [hx, hy0 + 0.3, hz0], [hx, hy1, hz0], [hx, hy1, hz1]] : [[hx, hy0 + 0.3, hz0], [hx, hy0 + 0.3, hz1], [hx, hy1, hz1], [hx, hy1, hz0]]
        group.add(new THREE.Mesh(quad(...hp, [0, 0, hu, 0, hu, hv, 0, hv]), hm))
        endWalls(xb + side, xb + side * 9, hz0, hz1, hy0, hH, hc)
        // posts and a sagging rope (or chain) along the front
        const postM = cached('lotPost', () => paint(0xd8d6cc, { rough: 0.6, name: 'lotPost' }))
        const n = Math.max(2, Math.round((z1 - z0) / 2.5))
        for (let k = 0; k <= n; k++) {
          const pz = z0 + 0.3 + (z1 - z0 - 0.6) * k / n
          const p = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.7, 8), postM)
          p.position.set(xf - side * 0.15, y0 + 0.35, pz); group.add(p)
        }
        const rope = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, z1 - z0 - 0.6), cached('rope', () => paint(0xc8b020, { rough: 0.7, name: 'rope' })))
        rope.position.set(xf - side * 0.15, y0 + 0.6, zc); group.add(rope)
        if (park) {   // a small car-park sign on a post
          const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.2, 8), postM)
          sp.position.set(xf + side * 0.3, y0 + 1.1, z1 - 0.6); group.add(sp)
          const sm = cached('lotSign', () => new THREE.MeshStandardMaterial({ map: signTexture('月極駐車場', '#f4f2ea', '#1b3f8f'), roughness: 0.6, name: 'lotSign' }))
          const sb = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.45, 1.6), sm)
          sb.position.set(xf + side * 0.3, y0 + 2.0, z1 - 0.6); group.add(sb)
        } else for (let k = 0; k < 8; k++) {   // weeds on the gravel
          const wd = new THREE.Mesh(new THREE.IcosahedronGeometry(0.15 + rnd() * 0.2, 0), cached('weed', () => paint(0x5a6a3a, { rough: 0.9, name: 'weed' })))
          wd.position.set(xf + side * (0.5 + rnd() * (D - 1)), y0 + 0.05, z0 + rnd() * (z1 - z0)); wd.scale.y = 0.5; group.add(wd)
        }
        prevH = 0
        continue
      }
      // mostly low two-storey shops with sky above them (photo), a few three, rarely four
      const rf = rnd()
      let floors = rf < 0.14 ? 1 : rf < 0.78 ? 2 : rf < 0.95 ? 3 : 4
      // the right-hand row in the start view stays low (photo: two storeys, sky over them)
      if (side > 0 && zc > 430 && zc < 600) floors = Math.min(floors, 2)
      const H = floors * 3.0 + 0.8 + rnd() * 0.8
      const D = 11 + rnd() * 4
      const y0 = streetY(zc) + 0.15
      // some buildings stand back behind a forecourt (parking for a car or two)
      const sb = rnd() < 0.04 ? 4 + rnd() * 3 : 0
      const xf = side * (FRONT_X + sb), xb = side * (FRONT_X + sb + D)
      if (sb) {
        const fg = new THREE.PlaneGeometry(sb, z1 - z0).rotateX(-Math.PI / 2)
        fg.translate(side * (FRONT_X + sb / 2), y0 + 0.01, zc); uvMetres(fg, 'xz')
        group.add(new THREE.Mesh(fg, cached('lotAsphalt', () => M.asphalt())))
      }
      const wallC = pick(wallColors)
      const wall = cached('w' + wallC, () => wallMat(wallC))
      // body
      // the body sits 0.35 m back from the building line: the shopfront and the facade panel
      // are in front of it
      // (at street level it steps back to the shopfront, 0.75 m in, which would otherwise sit
      // hidden inside it)
      const xr = xf + side * 0.35, xs = xf + side * 0.77, ys = 3.0
      const body = new THREE.BoxGeometry(D - 0.35, H - ys, w)
      body.translate((xr + xb) / 2, y0 + (H + ys) / 2, zc)
      uvMetres(body)
      const low = new THREE.BoxGeometry(D - 0.77, ys + 1, w)
      low.translate((xs + xb) / 2, y0 + (ys - 1) / 2, zc)
      uvMetres(low)
      group.add(new THREE.Mesh(mergeGeometries([body, low]), wall))
      // upper facade (just proud of the body face)
      const fi = Math.floor(rnd() * facades.length)
      const lit = fi < 6 && rnd() < 0.6
      const fm = cached('fa' + fi + wallC + (lit ? 'L' : ''), () => {
        const m = new THREE.MeshStandardMaterial({ map: facades[fi], color: fi >= 9 ? 0xffffff : wallC, roughness: 0.85, name: 'facade' })
        if (lit) { m.emissive.set(0xffffff); m.emissiveMap = litWindows[fi]; m.emissiveIntensity = 1.3 }
        m.userData.weather = { streaks: 0.6, grime: 0.4 }
        return m
      })
      const fx = xf - side * 0.02, yb = y0 + 3.6, yt = y0 + H - 0.4
      const kb = fi >= 6 && fi <= 8   // 看板建築: one board over the whole front, not tiled
      // Showa 看板建築 (copper plate, ornamented mortar, painted tin) on the old two-storey
      // shophouses and in place of the plain name boards
      const showaK = (kb || (floors <= 2 && rnd3() < 0.3)) ? Math.floor(rnd3() * 3) : -1
      const fmS = showaK >= 0 ? kanbanMat(showaK) : fm
      const uu = kb || showaK >= 0 ? 1 : w / 8, vv = kb || showaK >= 0 ? 1 : (yt - yb) / 6
      const pts = side < 0
        ? [[fx, yb, z1], [fx, yb, z0], [fx, yt, z0], [fx, yt, z1]]
        : [[fx, yb, z0], [fx, yb, z1], [fx, yt, z1], [fx, yt, z0]]
      group.add(new THREE.Mesh(quad(...pts, [0, 0, uu, 0, uu, vv, 0, vv]), fmS))
      if (showaK >= 0) {
        // the false front stands above the roof: a moulded cornice and a raised centre panel
        const tm = kanbanTrim[showaK], zz0 = Math.min(z0, z1), L = Math.abs(z1 - z0)
        const g1 = new THREE.BoxGeometry(0.3, 0.55, L + 0.1); g1.translate(fx - side * 0.1, yt + 0.45, zc)
        const g2 = new THREE.BoxGeometry(0.22, 0.5, L * 0.42); g2.translate(fx - side * 0.08, yt + 0.97, zc)
        const g3 = new THREE.BoxGeometry(0.42, 0.1, L + 0.3); g3.translate(fx - side * 0.16, yt + 0.74, zc)
        const g4 = new THREE.BoxGeometry(0.3, 0.08, L * 0.42 + 0.2); g4.translate(fx - side * 0.12, yt + 1.25, zc)
        group.add(new THREE.Mesh(mergeGeometries([g1, g2, g3, g4]), tm))
        void zz0
      }
      // relief (the walls must not read as flat boards): sills and lintels proud of the wall at
      // each window of the grid designs (where their texture puts them), a floor band over
      // the arcade and a cornice lip at the top; one merged mesh per building
      {
        const parts = [], along = (a, y, len, hgt, dep) => {
          const g = new THREE.BoxGeometry(dep, hgt, len)
          const zz = side < 0 ? z1 - a - len / 2 : z0 + a + len / 2
          g.translate(fx - side * dep / 2, y, zz); parts.push(g)
        }
        along(0, yb + 0.06, w, 0.14, 0.12)               // floor band
        along(-0.05, yt + 0.09, w + 0.1, 0.2, 0.22)      // cornice lip
        if (fi < 6 && showaK < 0) {
          const n = fi < 2 ? 2 : fi < 4 ? 3 : 1, ww = n === 1 ? 512 * 0.7 : 512 / n * 0.62, wh = 192 * (fi % 2 ? 0.45 : 0.55)
          for (let k = 0; yb + k * 6 < yt; k++) for (let f = 0; f < 2; f++) for (let r = 0; r * 8 < w; r++) for (let i = 0; i < n; i++) {
            const cx = (i + 0.5) * 512 / n, py = f * 192 + 192 * 0.22
            const a = r * 8 + (cx - ww / 2) / 64, len = ww / 64
            const top = yb + (k + 1) * 6 - py / 64, bot = top - wh / 64
            if (a < 0.1 || a + len > w - 0.1 || bot < yb + 0.2 || top > yt - 0.2) continue
            along(a - 0.12, bot - 0.1, len + 0.24, 0.07, 0.16)   // sill
            along(a - 0.05, top + 0.08, len + 0.1, 0.06, 0.07)   // lintel
            along(a - 0.08, (top + bot) / 2, 0.06, top - bot, 0.08)          // jambs
            along(a + len + 0.02, (top + bot) / 2, 0.06, top - bot, 0.08)
          }
        }
        group.add(new THREE.Mesh(mergeGeometries(parts), cached('trim' + wallC, () => {
          const c = new THREE.Color(wallC).multiplyScalar(0.82)
          return paint(c.getHex(), { rough: 0.8, name: 'trim', weather: { streaks: 0.5, grime: 0.5 } })
        })))
      }
      // end walls: a cladding with windows over both sides of the box (the part behind the
      // neighbour is hidden anyway); equipment on the street-facing (+z) side where it stands
      // above the building in front of it (photo: AC units on brackets, pipes, meters, a sign)
      {
        endWalls(xr, xb, z0, z1, y0, H, wallC)
        wallKit(xr, xb, z1, 1, y0, Math.max(prevH, 3.2), H)
        prevH = gap ? 0 : H
      }
      // a name board across the upper front (photo: 時計店, 書店 boards over the arcade),
      // generic names; slightly faded, on a thin steel frame
      if (!kb && H > 6 && rnd() < 0.35) {
        const nm = pick(['山本', '丸三', '中央', '大黒', '富士見', '新井', '松本', '一富士']) + ' ' + pick(TRADES).replace(' ', '')
        const [bb, bf] = pick([['#f2efe6', '#1b1b1b'], ['#f2efe6', '#1e3a7a'], ['#1d3a6a', '#f4f1e8'], ['#efe6cf', '#9a1e16'], ['#2a4a2e', '#f0ead8']])
        const bm = cached('nb' + nm + bb, () => {
          const m = new THREE.MeshStandardMaterial({ map: signTexture(nm, bb, bf), roughness: 0.6, name: 'nameBoard' })
          m.userData.weather = { streaks: 0.4, grime: 0.3 }
          return m
        })
        const L = Math.min(w - 0.8, 7.5), bh = Math.min(1.2, L / 5.3), by0 = yb + 0.35 + rnd() * 0.6, bx = xf - side * 0.12
        const bp = side < 0
          ? [[bx, by0, zc + L / 2], [bx, by0, zc - L / 2], [bx, by0 + bh, zc - L / 2], [bx, by0 + bh, zc + L / 2]]
          : [[bx, by0, zc - L / 2], [bx, by0, zc + L / 2], [bx, by0 + bh, zc + L / 2], [bx, by0 + bh, zc - L / 2]]
        group.add(new THREE.Mesh(quad(...bp), bm))
        const edge = new THREE.Mesh(new THREE.BoxGeometry(0.1, bh + 0.08, L + 0.08), cached('nbFrame', () => paint(0x5a5a58, { rough: 0.6, metal: 0.4, name: 'nameBoardFrame', weather: { rust: 0.3 } })))
        edge.position.set(bx + side * 0.06, by0 + bh / 2, zc); group.add(edge)
      }
      // street level: lit glass shopfront or a roller shutter, slightly recessed
      const sx = xf + side * 0.75   // set well back: dark under the arcade (photo)
      const rf2 = rnd(), fi2 = rf2 < 0.2 ? 4 + Math.floor(rnd() * 2) : rf2 < 0.32 ? 6 + Math.floor(rnd() * 2) : Math.floor(rnd() * 4)
      const fw = (z1 - z0 - 0.6) / 4
      const sp = side < 0
        ? [[sx, y0, z1 - 0.3], [sx, y0, z0 + 0.3], [sx, y0 + 2.7, z0 + 0.3], [sx, y0 + 2.7, z1 - 0.3]]
        : [[sx, y0, z0 + 0.3], [sx, y0, z1 - 0.3], [sx, y0 + 2.7, z1 - 0.3], [sx, y0 + 2.7, z0 + 0.3]]
      // shutters with the shop's name painted on (Showa), the others plain
      const paintedS = (fi2 === 4 || fi2 === 5) && rnd3() < 0.6
      const frontM = paintedS ? variant(shutterMats, 6, () => {
        const m = new THREE.MeshStandardMaterial({ map: paintedShutter(), roughness: 0.5, metalness: 0.3, name: 'shutter' })
        m.userData.weather = { grime: 0.4, rust: 0.2 }
        return m
      }) : fi2 < 4 && rnd3() < 0.45 ? variant(doorMats, 6, () => {   // old glass sliding doors instead of a modern window
        const t = glassDoorFront()
        const m = new THREE.MeshStandardMaterial({ map: t, color: 0x3a3028, emissive: 0xffd8a8, emissiveMap: t, emissiveIntensity: 1.3, roughness: 0.2, name: 'shopfront' })
        m.userData.weather = { grime: 0.4 }
        return m
      }) : frontMats[fi2]
      const fu = paintedS ? Math.max(1, Math.round(fw)) : fw   // (the painted name whole, not cut)
      group.add(new THREE.Mesh(quad(...sp, [0, 0, fu, 0, fu, 1, 0, 1]), frontM))
      // 暖簾 hanging in the doorway of some of the open shops
      if (fi2 < 4 && rnd3() < 0.25) {
        const nm = variant(norenMats, 7, () => new THREE.MeshStandardMaterial({ map: norenTexture(pick3(NOREN_WORDS)), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.95, name: 'noren' }))
        const nz = zc + (rnd3() - 0.5) * Math.max(0, z1 - z0 - 3), nx = sx - side * 0.1, nw = 1.9
        const np = side < 0
          ? [[nx, y0 + 1.75, nz + nw / 2], [nx, y0 + 1.75, nz - nw / 2], [nx, y0 + 2.65, nz - nw / 2], [nx, y0 + 2.65, nz + nw / 2]]
          : [[nx, y0 + 1.75, nz - nw / 2], [nx, y0 + 1.75, nz + nw / 2], [nx, y0 + 2.65, nz + nw / 2], [nx, y0 + 2.65, nz - nw / 2]]
        group.add(new THREE.Mesh(quad(...np), nm))
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, nw + 0.2, 6), frame); rod.rotation.x = Math.PI / 2; rod.position.set(nx, y0 + 2.67, nz); group.add(rod)
      }
      // a barber pole beside a shop now and then
      if (rnd3() < 0.04) barberPole(group, xf - side * 0.3, y0, z0 + 0.45)
      // a tin bucket or two by the door
      if (rnd3() < 0.12) bucket(group, xf - side * (0.4 + rnd3() * 0.3), y0, z0 + 0.5 + rnd3() * (z1 - z0 - 1))
      // at dusk the lit shop spills a warm pool of light onto the pavement in front of it
      if (fi2 < 4) pool(xf - side * 0.9, y0, zc, 2.6, z1 - z0 - 0.4, 0.9)
      for (const pz of [z0 + 0.15, z1 - 0.15]) {
        const pil = new THREE.Mesh(new THREE.BoxGeometry(0.8, 3.6, 0.2), cached('pil', () => paint(0x5a524a, { rough: 0.7, name: 'pilaster', weather: { grime: 0.5 } })))
        pil.position.set(xf + side * 0.4, y0 + 1.8, pz); group.add(pil)
      }
      // potted plants and flowers on the pavement in front of some shops
      if (rnd() < 0.45) for (let k = 0, n = 1 + Math.floor(rnd() * 3); k < n; k++) {
        const pz = z0 + 0.6 + rnd() * (z1 - z0 - 1.2), px = xf - side * (0.35 + rnd() * 0.3)
        const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.15, 0.35, 10), planter)
        pot.position.set(px, y0 + 0.175, pz); group.add(pot)
        // a low mound of leaves with small blooms dotted over it (not a ball)
        const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(0.16, 1), leaves)
        bush.position.set(px, y0 + 0.4, pz); bush.scale.set(1.1, 0.6, 1.1); group.add(bush)
        if (rnd() < 0.6) for (let q = 0; q < 6; q++) {
          const f = new THREE.Mesh(new THREE.IcosahedronGeometry(0.035 + rnd() * 0.02, 0), blossom)
          f.position.set(px + (rnd() - 0.5) * 0.3, y0 + 0.45 + rnd() * 0.12, pz + (rnd() - 0.5) * 0.3); group.add(f)
        }
      }
      // fascia sign above the shopfront
      const trade = pick(TRADES)
      const [bg, fg] = pick([['#ece6d8', '#2a2e40'], ['#3e4a5e', '#ece6d8'], ['#6a3a30', '#efe2c8'], ['#ece6d8', '#7a2a22'], ['#d8cfbe', '#2a2420']])   // faded (photo)
      const sm = cached('f' + trade + bg, () => new THREE.MeshStandardMaterial({ map: signTexture(trade, bg, fg), roughness: 0.6, name: 'fascia' }))
      const fy0 = y0 + 2.85, fy1 = y0 + 3.55, fxx = xf - side * 0.06
      const sl = Math.min(w - 0.6, 6)
      const sz0 = zc - sl / 2, sz1 = zc + sl / 2
      const fp = side < 0
        ? [[fxx, fy0, sz1], [fxx, fy0, sz0], [fxx, fy1, sz0], [fxx, fy1, sz1]]
        : [[fxx, fy0, sz0], [fxx, fy0, sz1], [fxx, fy1, sz1], [fxx, fy1, sz0]]
      group.add(new THREE.Mesh(quad(...fp), sm))
      // The simple arcade over the pavement (as along the real street): pleated striped canvas
      // sloping from above the fascia out to the kerb on a pipe frame, a valance along its
      // front edge, red paper lanterns hanging under it.
      if (!sb) {
        const si = Math.floor(rnd() * stripes.length)
        const am = cached('aw' + si, () => {
          const m = new THREE.MeshStandardMaterial({ map: stripes[si], roughness: 0.9, side: THREE.DoubleSide, name: 'arcade' })
          m.userData.weather = { grime: 0.6, streaks: 0.3 }
          return m
        })
        const xo = side * (ROAD_HALF + 0.45)                 // front edge, over the kerb (photo: a deep arcade)
        const ya = y0 + 3.5 + rnd() * 0.1, yo = y0 + 2.8 + rnd() * 0.08
        // pleats every 0.25 m across the run (z), each a shallow V
        const P = Math.max(2, Math.round((z1 - z0) / 0.25)), pos = [], uv = [], idx = []
        for (let k = 0; k <= P * 2; k++) {
          const z = z0 + (z1 - z0) * k / (P * 2), dip = k % 2 ? -0.05 : 0
          pos.push(xf, ya + dip, z, xo, yo + dip, z)
          uv.push(k / 2 * 0.25, 0, k / 2 * 0.25, 1)
        }
        for (let k = 0; k < P * 2; k++) { const i = k * 2; idx.push(i, i + 2, i + 1, i + 1, i + 2, i + 3) }
        const g = new THREE.BufferGeometry()
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
        g.setIndex(idx); g.computeVertexNormals()
        group.add(new THREE.Mesh(g, am))
        // valance: a vertical strip of the same canvas along the front
        const vp = side < 0
          ? [[xo, yo - 0.6, z1], [xo, yo - 0.6, z0], [xo, yo, z0], [xo, yo, z1]]
          : [[xo, yo - 0.6, z0], [xo, yo - 0.6, z1], [xo, yo, z1], [xo, yo, z0]]
        const rep = (z1 - z0) / 1.0
        // (Showa) about half the valances carry the shop's name and an old short phone number
        if (rnd3() < 0.5 && zc < 500) {   // (the start view keeps the photo's striped valances)
          const vm = variant(valanceMats, 14, () => {
            const [vb, vf] = pick3([['#efe8d8', '#a8302a'], ['#bc6a62', '#f6f0e2'], ['#efe8d8', '#1e3a6a'], ['#4a6078', '#f2ece0'], ['#ece4cc', '#2a2a2a']])
            const m = new THREE.MeshStandardMaterial({ map: valanceTexture(vb, vf), roughness: 0.9, side: THREE.DoubleSide, name: 'arcade' })
            m.userData.weather = { grime: 0.6, streaks: 0.3 }
            return m
          })
          group.add(new THREE.Mesh(quad(...vp, [0, 0, 1, 0, 1, 1, 0, 1]), vm))
        } else group.add(new THREE.Mesh(quad(...vp, [0, 0, rep, 0, rep, 0.6, 0, 0.6]), am))
        // pipe frame: posts at the kerb, a front beam, rafters back to the wall
        const postM = postMs[Math.floor(rnd() * postMs.length)]
        // dark-brown posts along the kerb every 2-3 m (photo), rising above the canvas, with a
        // rafter from each back to the wall
        for (let pz = z0 + 0.2 + rnd() * 0.6; pz < z1 - 0.1; pz += 2.4 + rnd() * 1.6) {
          const ph = yo - y0 - 0.03   // up to the awning frame, which sits on them (photo)
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, ph, 0.1), postM)
          post.position.set(xo + side * 0.06, y0 + ph / 2, pz); group.add(post)
          const raf = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, Math.hypot(xf - xo, ya - yo), 6), frame)
          raf.position.set((xf + xo) / 2, (ya + yo) / 2 - 0.06, pz)
          raf.lookAt(xo, yo - 0.06, pz); raf.rotateX(Math.PI / 2); group.add(raf)
        }
        const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, z1 - z0, 6), frame)
        beam.rotation.x = Math.PI / 2; beam.position.set(xo + side * 0.03, yo - 0.62, (z0 + z1) / 2); group.add(beam)
        // lanterns under the canvas, a little in from the front
        const red = rnd() < 0.1
        if (rnd() < (red ? 0.45 : 0.28)) for (let lz = z0 + 0.8 + rnd() * 2; lz < z1 - 0.5; lz += 4.5 + rnd() * 5) {
          const lx = xo - side * 0.5, ly = yo - 0.55
          const l = new THREE.Mesh(red ? lanternGeo : globeGeo, red ? lantern : globe); l.position.set(lx, ly, lz); group.add(l)
          pool(lx - side * 0.6, y0, lz, 4.2, 4.2, red ? 0.6 : 0.9)
          for (const dy of red ? [0.21, -0.21] : [0.15]) {
            const c = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.04, 10), lanternCap)
            c.position.set(lx, ly + dy, lz); group.add(c)
          }
          const st = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.25, 4), lanternCap)
          st.position.set(lx, ly + (red ? 0.33 : 0.27), lz); group.add(st)
        }
      }
      // projecting vertical sign on some upper floors
      if (rnd() < 0.19) {
        const vt = pick(TRADES)
        // photo: mostly white boards with black or dark-green lettering, now and then a maroon
        // board with gold lettering
        const [b2, f2] = pick([['#e6e0d2', '#1a1a1a'], ['#e6e0d2', '#1f4a2a'], ['#e6e0d2', '#1a1a1a'], ['#5e3a32', '#e0c890'], ['#e4ddcc', '#1d2a55'], ['#4e6070', '#f0f0ea']])
        // (the start view keeps the boards the photo has; enamel ones further up)
        // (the board is made either way: its texture draws with rnd(), which lays out the street)
        const vm0 = cached('v' + vt + b2, () => new THREE.MeshStandardMaterial({ map: verticalSignTexture(vt, b2, f2), roughness: 0.6, name: 'vsign' }))
        const vm = rnd3() < 0.45 && zc < 470
          ? variant(enamelMats, 10, () => new THREE.MeshStandardMaterial({ map: enamelSign(pick3(ENAMEL_WORDS)), roughness: 0.35, name: 'vsign' }))
          : vm0
        const tall = floors >= 3 && rnd() < 0.5, VH = (tall ? 4.4 : 2.6) + rnd() * 0.9, VW = 0.6 + rnd() * 0.4
        const box = new THREE.BoxGeometry(VW, VH, 0.2 + rnd() * 0.1)
        // UVs: the sign texture on both broad faces (±Z), plain edges
        const uv = box.attributes.uv
        for (let i = 0; i < uv.count; i++) if (i < 16) uv.setXY(i, 0.02, 0.02)
        const sign = new THREE.Mesh(box, vm)
        sign.position.set(xf - side * 0.55, y0 + 4.2 + VH / 2, zc + (rnd() - 0.5) * w * 0.5)
        group.add(sign)
      }
      // (Showa) a small enamel 袖看板 low over the arcade, or a lit sign box (glows at dusk)
      if (rnd3() < (zc > 450 ? 0.1 : 0.3)) {
        const lit = rnd3() < 0.35
        const sm2 = lit
          ? variant(litMats, 7, () => { const t = litBoxTexture(pick3(LIT_WORDS)); return new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 1.5, roughness: 0.4, name: 'showaLit' }) })
          : variant(enamelMats, 10, () => new THREE.MeshStandardMaterial({ map: enamelSign(pick3(ENAMEL_WORDS)), roughness: 0.35, name: 'vsign' }))
        const SH = lit ? 1.5 + rnd3() * 0.5 : 1.1 + rnd3() * 0.5, SW = lit ? 0.45 : 0.4
        const box = new THREE.BoxGeometry(SW, SH, lit ? 0.22 : 0.06)
        const uv = box.attributes.uv
        for (let i = 0; i < uv.count; i++) if (i < 16) uv.setXY(i, 0.02, 0.02)
        const sg = new THREE.Mesh(box, sm2)
        sg.position.set(xf - side * (0.3 + SW / 2), y0 + 3.75 + SH / 2, z0 + 0.5 + rnd3() * Math.max(0.1, z1 - z0 - 1)); group.add(sg)
        const brk = new THREE.Mesh(new THREE.BoxGeometry(SW + 0.3, 0.04, 0.04), frame); brk.position.set(xf - side * (0.15 + SW / 2), y0 + 3.75 + SH - 0.05, sg.position.z); group.add(brk)
        if (lit) pool(xf - side * 1.0, y0, sg.position.z, 2.4, 2.4, 0.35)
      }
      // upper-floor clutter (photo): air-conditioner outdoor units, a downpipe, now and then a
      // balcony with a railing, and a signboard on the roof
      if (floors >= 2) {
        const acM = cached('ac', () => paint(0xd9d9d2, { rough: 0.6, name: 'acUnit', weather: { grime: 0.5, streaks: 0.4 } }))
        const fanM = cached('acFan', () => paint(0x3a3a38, { rough: 0.7, name: 'acFan' }))
        for (let k = 0, n = Math.floor(rnd() * 3); k < n; k++) {
          const fl = 1 + Math.floor(rnd() * (floors - 1)), az = z0 + 0.8 + rnd() * (z1 - z0 - 1.6)
          const ay = y0 + fl * 3 + 0.6 + rnd() * 1.4
          const u = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.6, 0.8), acM)
          u.position.set(xf - side * 0.17, ay, az); group.add(u)
          const f = new THREE.Mesh(new THREE.CircleGeometry(0.2, 12), fanM)
          f.position.set(xf - side * 0.325, ay, az + 0.1); f.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2; group.add(f)
        }
        const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, H - 0.2, 6), cached('pipe', () => paint(0x8f8a80, { rough: 0.5, name: 'downpipe' })))
        pipe.position.set(xf - side * 0.07, y0 + (H - 0.2) / 2, z0 + 0.25); group.add(pipe)
        if (rnd() < 0.25) {
          const fl = 1 + Math.floor(rnd() * (floors - 1)), by = y0 + fl * 3 + 0.25
          const slab = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.15, z1 - z0 - 0.8), cached('balc', () => paint(0xb9b6ae, { rough: 0.8, name: 'balcony', weather: { streaks: 0.6, grime: 0.4 } })))
          slab.position.set(xf - side * 0.45, by, zc); group.add(slab)
          // railing: one panel with the balusters drawn in (cut out by alpha)
          const rm = cached('railPanel', () => {
            const t = canvasTexture(64, 64, (c, w, h) => {
              c.clearRect(0, 0, w, h); c.fillStyle = '#6a6e70'
              c.fillRect(0, 0, w, 7); c.fillRect(0, h - 5, w, 5)
              for (let x = 2; x < w; x += 8) c.fillRect(x, 0, 3, h)
            })
            t.wrapS = THREE.RepeatWrapping
            const m = new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.5, transparent: false, side: THREE.DoubleSide, roughness: 0.4, metalness: 0.5, name: 'balconyRail' })
            return m
          })
          const L = z1 - z0 - 0.8, rx = xf - side * 0.88
          const rp = [[rx, by + 0.05, zc - L / 2], [rx, by + 0.05, zc + L / 2], [rx, by + 1.05, zc + L / 2], [rx, by + 1.05, zc - L / 2]]
          group.add(new THREE.Mesh(quad(...rp, [0, 0, L / 0.5, 0, L / 0.5, 1, 0, 1]), rm))
        }
      }
      if (rnd() < 0.14) {   // roof signboard facing the street
        const rt = pick(TRADES)
        const [rb, rfg] = pick([['#f4f1e8', '#1b2a66'], ['#1d3f7a', '#ffffff'], ['#f6f2e4', '#b0221a']])
        const rm = cached('r' + rt + rb, () => new THREE.MeshStandardMaterial({ map: signTexture(rt, rb, rfg), roughness: 0.6, name: 'roofSign' }))
        const L = Math.min(w - 1, 6), ry0 = y0 + H + 0.5, ry1 = ry0 + 1.3, rx = xf + side * 0.6
        const rp = side < 0
          ? [[rx, ry0, zc + L / 2], [rx, ry0, zc - L / 2], [rx, ry1, zc - L / 2], [rx, ry1, zc + L / 2]]
          : [[rx, ry0, zc - L / 2], [rx, ry0, zc + L / 2], [rx, ry1, zc + L / 2], [rx, ry1, zc - L / 2]]
        group.add(new THREE.Mesh(quad(...rp), rm))
        for (const dz of [-L / 2 + 0.3, L / 2 - 0.3]) {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.8, 0.08), cached('pipe', () => null))
          leg.position.set(rx + side * 0.1, y0 + H + 0.9, zc + dz); group.add(leg)
        }
      }
      // roof clutter: parapet cap and a tank or AC unit now and then
      const cap = new THREE.BoxGeometry(0.3, 0.25, w)
      cap.translate(xf + side * 0.15, y0 + H + 0.12, zc)
      group.add(new THREE.Mesh(cap, cached('parapet', () => paint(0x6f6b66, { rough: 0.8, name: 'parapet' }))))
      if (rnd() < 0.3) {
        const tk = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 1.4, 14), cached('tank', () => paint(0xb8bcbd, { rough: 0.5, metal: 0.4, name: 'tank' })))
        tk.position.set(xf + side * (3 + rnd() * 4), y0 + H + 0.7, zc); group.add(tk)
      }
    }
  }
  // the town carrying on up the road beyond the modelled street (to ~2.5 km): low blocks with a
  // window grid on both sides, a few taller ones, poles and an overhead sign now and then, so
  // the vanishing point fills with layered, hazy buildings instead of an empty road
  {
    const byMat = new Map(), add = (mat, g) => { if (!byMat.has(mat)) byMat.set(mat, []); byMat.get(mat).push(g) }
    for (const side of [-1, 1]) for (let z = STREET.z0; z > -2500; ) {
      const w = 7 + rnd() * 9, z1 = z - (rnd() < 0.15 ? 3 + rnd() * 6 : 0), z0 = z1 - w
      z = z0
      const H = (rnd() < 0.7 ? 2 : rnd() < 0.7 ? 3 : 5) * 3 + 1 + rnd(), D = 10 + rnd() * 6
      const x0 = side * (FRONT_X + rnd() * 2.5), y0 = streetY((z0 + z1) / 2) + 0.15
      const g = new THREE.BoxGeometry(D, H + 1, w)
      g.translate(x0 + side * D / 2, y0 + (H - 1) / 2, (z0 + z1) / 2); uvMetres(g)
      const wallC = pick(wallColors)
      add(cached('fw' + wallC, () => paint(new THREE.Color(wallC).multiplyScalar(0.9).getHex(), { rough: 0.85, name: 'farWall' })), g)   // plain paint: not split for per-vertex light
      // its front: the window-grid facade, then a dark shopfront band and a pale fascia
      const fi = Math.floor(rnd() * 6), fx = x0 - side * 0.03, yb = y0 + 3.4, yt = y0 + H - 0.3
      const pts = side < 0 ? [[fx, yb, z1], [fx, yb, z0], [fx, yt, z0], [fx, yt, z1]] : [[fx, yb, z0], [fx, yb, z1], [fx, yt, z1], [fx, yt, z0]]
      add(cached('fa' + fi + wallC, () => {
        const m = new THREE.MeshStandardMaterial({ map: facades[fi], color: wallC, roughness: 0.85, name: 'facade' })
        m.userData.weather = { streaks: 0.6, grime: 0.4 }
        return m
      }), quad(...pts, [0, 0, w / 8, 0, w / 8, (yt - yb) / 6, 0, (yt - yb) / 6]))
      const sh = new THREE.BoxGeometry(0.2, 2.6, w - 0.4); sh.translate(x0 - side * 0.1, y0 + 1.3, (z0 + z1) / 2)
      add(cached('farFront', () => paint(0x2e2a26, { rough: 0.6, name: 'farFront' })), sh)
      const fa = new THREE.BoxGeometry(0.25, 0.6, w - 0.6); fa.translate(x0 - side * 0.12, y0 + 2.95, (z0 + z1) / 2)
      add(cached('farFascia' + (fi % 3), () => paint([0xe8e2d4, 0x6a3a30, 0x3e4a5e][fi % 3], { rough: 0.6, name: 'farFascia' })), fa)
    }
    // poles along the far road and a few rooftop signboards, for depth
    const poleG = [], signG = []
    for (const side of [-1, 1]) for (let z = STREET.z0 - 10 - rnd() * 20; z > -2400; z -= 26 + rnd() * 18) {
      const y0 = streetY(z) + 0.15, H = 10 + rnd() * 2, p = new THREE.CylinderGeometry(0.1, 0.15, H, 6)
      p.translate(side * (ROAD_HALF + 0.2), y0 + H / 2, z); poleG.push(p)
      const arm = new THREE.BoxGeometry(1.6, 0.08, 0.08); arm.translate(side * (ROAD_HALF + 0.2), y0 + H - 0.4, z); poleG.push(arm)
      if (rnd() < 0.25) {
        const sgn = new THREE.BoxGeometry(0.2, 1.4, 3 + rnd() * 3); sgn.translate(side * (FRONT_X + 0.8), y0 + 8 + rnd() * 4, z + 6); signG.push(sgn)
      }
    }
    add(cached('farPole', () => paint(0x7e807e, { rough: 0.85, name: 'farPole' })), mergeGeometries(poleG))
    add(cached('farSign', () => paint(0xe2ddd0, { rough: 0.6, name: 'farSign' })), mergeGeometries(signG))
    for (const [mat, gs] of byMat) {
      const mesh = new THREE.Mesh(mergeGeometries(gs), mat)
      // the tiled window facades far up the road: lit as distant (no split into small triangles)
      if (mat.name === 'facade') mesh.userData.distant = true
      group.add(mesh)
    }
  }
  // buildings along the cross streets, seen down the gaps: plain blocks with a facade
  for (const c of CROSS) for (const s of [-1, 1]) for (const zs of [1, -1]) {
    let x = FRONT_X + 0.5
    while (x < 45) {
      const w = 6 + rnd() * 6, D = 9 + rnd() * 4, H = (rnd() < 0.5 ? 2 : 3) * 3 + 0.8 + rnd()
      const zf = c.z + zs * (c.w / 2 + 1.8), zb = zf + zs * D
      const y0 = streetY(c.z) + 0.15
      const wallC = pick(wallColors)
      const wall = cached('w' + wallC, () => wallMat(wallC))
      const g = new THREE.BoxGeometry(w, H + 1, D)
      g.translate(s * (x + w / 2), y0 + (H - 1) / 2, (zf + zb) / 2)
      uvMetres(g)
      group.add(new THREE.Mesh(g, wall))
      // the facade toward the side street
      const fi = Math.floor(rnd() * facades.length)
      const fm = cached('fa' + fi + wallC, () => {
        const m = new THREE.MeshStandardMaterial({ map: facades[fi], color: wallC, roughness: 0.85, name: 'facade' })
        m.userData.weather = { streaks: 0.6, grime: 0.4 }
        return m
      })
      const fz = zf - zs * 0.02, xa = s * x, xb = s * (x + w), yb = y0 + 0.4, yt = y0 + H - 0.4
      const uu = w / 8, vv = (yt - yb) / 6
      const pts = zs * s > 0
        ? [[xb, yb, fz], [xa, yb, fz], [xa, yt, fz], [xb, yt, fz]]
        : [[xa, yb, fz], [xb, yb, fz], [xb, yt, fz], [xa, yt, fz]]
      group.add(new THREE.Mesh(quad(...pts, [0, 0, uu, 0, uu, vv, 0, vv]), fm))
      // the back (away from the side street) and the two ends get the side cladding: the backs
      // of the near row face up the main street (photo: windows, not a blank wall)
      endWalls(s * x, s * (x + w), Math.min(zf, zb), Math.max(zf, zb), y0, H, wallC, zs)
      wallKit(s * x, s * (x + w), zb, zs, y0, 3.2, H)
      const em = sideMat(wallC), za = zf, zc2 = zb, xe = s * (x - 0.015), xo2 = s * (x + w + 0.015)
      // near end (toward the main street) and far end, each wound to face outward
      if (s * zs > 0) { wallQuad([xe, za], [xe, zc2], y0, H, em); wallQuad([xo2, zc2], [xo2, za], y0, H, em) }
      else { wallQuad([xe, zc2], [xe, za], y0, H, em); wallQuad([xo2, za], [xo2, zc2], y0, H, em) }
      x += w + (rnd() < 0.2 ? 1 + rnd() * 2 : 0)
    }
  }
  return group
}
