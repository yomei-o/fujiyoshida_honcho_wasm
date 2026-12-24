// The Showa-era (昭和) look of the shopping street: 看板建築 fronts (a flat false front of
// copper plate gone verdigris, ornamented mortar, or painted tin over a wooden shophouse),
// awning valances with the shop's name and an old short phone number, shutters with the
// name painted on, 暖簾 at some doors, enamel projecting signs, and the street furniture of
// the period (barber pole, round postbox, green public phone, flags of the shopping
// association). Every name and number is invented; no real shops, brands or marks.
// Its own random stream, so the street laid out by shops.js / clutter.js does not move.
import * as THREE from 'three'
import { paint, canvasTexture } from './materials.js'

let seed3 = 424243
export const rnd3 = () => ((seed3 = (seed3 * 48271) % 2147483647) - 1) / 2147483646
export const pick3 = a => a[Math.floor(rnd3() * a.length)]

// old shop names (generic house names) and trades
export const OLD_NAMES = ['大黒屋', '丸十商店', '富士見堂', '亀屋', '吉田屋', '三河屋', '一富士屋', '丸金', '山二商店', '福田屋', '桔梗屋', '萬屋']
const MINCHO = '"Hiragino Mincho ProN", "Yu Mincho", serif'
const GOTHIC = '"Hiragino Sans", "Yu Gothic", sans-serif'
// an old short local number (two to four digits after a one-digit exchange: not dialable today)
const oldTel = () => `☎ ${1 + Math.floor(rnd3() * 8)}-${String(100 + Math.floor(rnd3() * 8900))}`

// years of weather on a painted board: faded toward the top, rust runs from the fixings,
// dirt streaks, a grimy foot
function weather(c, w, h, k = 1) {
  const fade = c.createLinearGradient(0, 0, 0, h)
  fade.addColorStop(0, `rgba(238,232,218,${(0.12 + rnd3() * 0.15) * k})`); fade.addColorStop(1, 'rgba(238,232,218,0)')
  c.fillStyle = fade; c.fillRect(0, 0, w, h)
  for (let i = 0; i < 10 * k; i++) {
    const x = rnd3() * w, y = rnd3() * h * 0.5, l = 20 + rnd3() * h * 0.5
    const g = c.createLinearGradient(0, y, 0, y + l); g.addColorStop(0, `rgba(120,62,28,${0.25 + rnd3() * 0.3})`); g.addColorStop(1, 'rgba(120,62,28,0)')
    c.fillStyle = g; c.fillRect(x, y, 2 + rnd3() * 3, l)
  }
  for (let i = 0; i < 30 * k; i++) { c.fillStyle = `rgba(55,45,35,${0.04 + rnd3() * 0.08})`; c.fillRect(rnd3() * w, rnd3() * h, 1 + rnd3() * 3, 10 + rnd3() * 50) }
}

// ---- 看板建築 upper fronts, 512 x 384 for 8 m x 6 m (carry their own colour)
export function kanbanFacades() {
  const out = []
  // 0: copper plate in an 網代 (basket-weave) pattern gone green-brown, a raised name panel,
  //    a stepped cornice line and two sash windows
  out.push(canvasTexture(512, 384, (c, w, h) => {
    // verdigris: a dull grey-green, browner where the rain does not wash it, the weave faint
    c.fillStyle = '#7f9a88'; c.fillRect(0, 0, w, h)
    for (let i = 0; i < 60; i++) {
      const r = 20 + rnd3() * 70, x0 = rnd3() * w, y0 = rnd3() * h, g = c.createRadialGradient(x0, y0, 0, x0, y0, r)
      const brown = rnd3() < 0.35
      g.addColorStop(0, brown ? 'rgba(110,86,62,.45)' : 'rgba(150,178,160,.35)'); g.addColorStop(1, 'rgba(0,0,0,0)')
      c.fillStyle = g; c.fillRect(x0 - r, y0 - r, 2 * r, 2 * r)
    }
    for (let y = 0; y < h; y += 12) for (let x = 0; x < w; x += 12) {
      c.fillStyle = `rgba(30,40,34,${0.06 + rnd3() * 0.05})`
      if (((x + y) / 12) % 2) for (let k = 3; k < 12; k += 4) c.fillRect(x, y + k, 12, 1)
      else for (let k = 3; k < 12; k += 4) c.fillRect(x + k, y, 1, 12)
    }
    for (let i = 0; i < 40; i++) { const x = rnd3() * w; const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(60,70,62,.18)'); g.addColorStop(1, 'rgba(60,70,62,0)'); c.fillStyle = g; c.fillRect(x, 0, 2 + rnd3() * 4, h) }
    c.fillStyle = 'rgba(40,30,20,.5)'; c.fillRect(0, 0, w, 10); c.fillRect(0, 28, w, 4)   // cornice lines
    c.fillStyle = '#d9d2bf'; c.fillRect(100, 52, 312, 92); c.fillStyle = 'rgba(0,0,0,.35)'; c.fillRect(100, 140, 312, 4)
    c.fillStyle = '#2c3a30'; c.font = `bold 66px ${MINCHO}`; c.textAlign = 'center'; c.textBaseline = 'middle'
    c.fillText(pick3(OLD_NAMES), w / 2, 100)
    for (const x of [70, 300]) { c.fillStyle = '#e8e4d8'; c.fillRect(x - 6, 190, 154, 132); c.fillStyle = '#2b3440'; c.fillRect(x, 196, 142, 120); c.fillStyle = '#d8d4c8'; c.fillRect(x + 69, 196, 4, 120); c.fillRect(x, 254, 142, 3) }
    weather(c, w, h, 0.8)
  }))
  // 1: mortar front with a pediment-like raised centre, pilasters, a moulded cornice drawn in,
  //    the name in raised characters, three arched windows
  out.push(canvasTexture(512, 384, (c, w, h) => {
    c.fillStyle = '#e6dfcd'; c.fillRect(0, 0, w, h)
    for (let i = 0; i < 30; i++) { const r = 30 + rnd3() * 80, x = rnd3() * w, y = rnd3() * h, g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, 'rgba(120,105,80,.12)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(x - r, y - r, 2 * r, 2 * r) }
    c.fillStyle = 'rgba(0,0,0,.18)'; for (let y = 8; y < 40; y += 10) c.fillRect(0, y, w, 3)        // cornice mouldings
    for (const x of [8, w - 40]) { c.fillStyle = 'rgba(255,255,255,.25)'; c.fillRect(x, 40, 32, h); c.fillStyle = 'rgba(0,0,0,.15)'; c.fillRect(x + 30, 40, 3, h) }   // pilasters
    c.fillStyle = 'rgba(0,0,0,.2)'; c.fillRect(60, 60, 392, 4); c.fillRect(60, 150, 392, 4)
    c.fillStyle = 'rgba(70,60,45,.95)'; c.font = `bold 70px ${MINCHO}`; c.textAlign = 'center'; c.textBaseline = 'middle'
    const nm = pick3(OLD_NAMES); c.fillText(nm, w / 2 + 2, 108); c.fillStyle = 'rgba(255,255,250,.5)'; c.fillText(nm, w / 2 - 1, 105)
    for (let i = 0; i < 3; i++) {
      const x = 70 + i * 135
      c.fillStyle = '#cfc6b0'; c.beginPath(); c.moveTo(x - 6, 340); c.lineTo(x - 6, 230); c.arc(x + 50, 230, 56, Math.PI, 0); c.lineTo(x + 106, 340); c.fill()
      c.fillStyle = '#2d3640'; c.beginPath(); c.moveTo(x, 334); c.lineTo(x, 230); c.arc(x + 50, 230, 50, Math.PI, 0); c.lineTo(x + 100, 334); c.fill()
      c.fillStyle = '#c8c4b8'; c.fillRect(x + 48, 180, 4, 154)
    }
    weather(c, w, h, 1.2)
  }))
  // 2: painted tin sheet over the front (dark brown-red, standing seams), the name in big
  //    white letters, small windows
  out.push(canvasTexture(512, 384, (c, w, h) => {
    const base = pick3([[118, 52, 40], [70, 78, 82], [96, 70, 46]])
    for (let x = 0; x < w; x += 32) { const v = rnd3() * 14; c.fillStyle = `rgb(${base[0] + v | 0},${base[1] + v | 0},${base[2] + v | 0})`; c.fillRect(x, 0, 32, h); c.fillStyle = 'rgba(255,255,255,.12)'; c.fillRect(x, 0, 2, h); c.fillStyle = 'rgba(0,0,0,.25)'; c.fillRect(x + 30, 0, 2, h) }
    c.fillStyle = '#f2ece0'; c.font = `bold 78px ${MINCHO}`; c.textAlign = 'center'; c.textBaseline = 'middle'
    c.fillText(pick3(OLD_NAMES), w / 2, 92)
    c.font = `bold 26px ${GOTHIC}`; c.fillText(oldTel(), w / 2, 150)
    for (const x of [90, 330]) { c.fillStyle = '#d8d2c4'; c.fillRect(x - 5, 205, 100, 110); c.fillStyle = '#2b3440'; c.fillRect(x, 210, 90, 100); c.fillStyle = '#ccc'; c.fillRect(x + 43, 210, 4, 100) }
    weather(c, w, h, 1.4)
  }))
  out.forEach(t => { t.wrapS = t.wrapT = THREE.RepeatWrapping })
  return out
}

// awning valance (0.6 m tall): the canvas colour with the name and number painted on
export function valanceTexture(bg, fg) {
  return canvasTexture(512, 48, (c, w, h) => {
    c.fillStyle = bg; c.fillRect(0, 0, w, h)
    c.fillStyle = 'rgba(0,0,0,.12)'; c.fillRect(0, h - 5, w, 5)
    c.fillStyle = fg; c.textBaseline = 'middle'
    c.font = `bold 32px ${MINCHO}`; c.textAlign = 'left'; c.fillText(pick3(OLD_NAMES), 18, h / 2 + 1)
    c.font = `bold 22px ${GOTHIC}`; c.textAlign = 'right'; c.fillText(oldTel(), w - 18, h / 2 + 2)
    for (let i = 0; i < 200; i++) { c.fillStyle = `rgba(40,30,20,${rnd3() * 0.07})`; c.fillRect(rnd3() * w, rnd3() * h, 2, 2) }
  })
}

// a closed roller shutter (4 m x 2.7 m, 512 x 346) with the shop's name painted on
export function paintedShutter() {
  return canvasTexture(512, 346, (c, w, h) => {
    c.fillStyle = pick3(['#8f969a', '#9aa09c', '#7f8a8c']); c.fillRect(0, 0, w, h)
    for (let y = 0; y < h; y += 7) { c.fillStyle = 'rgba(0,0,0,.2)'; c.fillRect(0, y, w, 2); c.fillStyle = 'rgba(255,255,255,.1)'; c.fillRect(0, y + 3, w, 1) }
    c.fillStyle = '#3c3f41'; c.fillRect(0, 0, w, 22); c.fillRect(0, 0, 10, h); c.fillRect(w - 10, 0, 10, h)
    const col = pick3(['rgba(150,30,24,.85)', 'rgba(26,54,120,.85)', 'rgba(30,80,50,.85)'])
    c.fillStyle = col; c.font = `bold 70px ${MINCHO}`; c.textAlign = 'center'; c.textBaseline = 'middle'
    c.fillText(pick3(OLD_NAMES), w / 2, h * 0.36)
    c.font = `bold 30px ${GOTHIC}`; c.fillText(pick3(['定休日 水曜', '御用の方は裏口へ', oldTel(), '毎度ありがとうございます']), w / 2, h * 0.58)
    const g = c.createLinearGradient(0, h * 0.6, 0, h); g.addColorStop(0, 'rgba(40,30,20,0)'); g.addColorStop(1, 'rgba(70,45,25,.4)')
    c.fillStyle = g; c.fillRect(0, 0, w, h)
    weather(c, w, h, 1)
  })
}

// 暖簾: indigo or brown cloth, split into panels, one word in white
export function norenTexture(word) {
  const [bg, fg] = pick3([['#1f2f55', '#f2efe6'], ['#2a2a2a', '#f2efe6'], ['#5a3424', '#f4ead6'], ['#7a1e1a', '#f6eedc']])
  return canvasTexture(256, 128, (c, w, h) => {
    c.clearRect(0, 0, w, h)
    const n = 4, pw = w / n
    for (let i = 0; i < n; i++) { c.fillStyle = bg; c.fillRect(i * pw + 2, 0, pw - 4, h) }
    c.fillStyle = 'rgba(0,0,0,.25)'; c.fillRect(0, 0, w, 10)
    c.fillStyle = fg; c.font = `bold 72px ${MINCHO}`; c.textAlign = 'center'; c.textBaseline = 'middle'
    const ch = [...word]; ch.forEach((k, i) => c.fillText(k, w / 2 + (i - (ch.length - 1) / 2) * 80, h * 0.56))
    for (let i = 0; i < 120; i++) { c.fillStyle = `rgba(255,255,255,${rnd3() * 0.05})`; c.fillRect(rnd3() * w, rnd3() * h, 2, 6) }
  })
}
export const NOREN_WORDS = ['そば', '御菓子', '酒', '呉服', '茶', 'めし', '甘味']

// enamel projecting sign (袖看板): saturated enamel colours, a white rim, chipped
export function enamelSign(text) {
  const [bg, fg] = pick3([['#c4231b', '#ffffff'], ['#1d3e8f', '#ffffff'], ['#f3f0e6', '#c4231b'], ['#f3f0e6', '#1d3e8f'], ['#1c6a3c', '#ffffff'], ['#e6c21c', '#1a1a1a']])
  return canvasTexture(96, 384, (c, w, h) => {
    c.fillStyle = '#f4f2ea'; c.fillRect(0, 0, w, h)
    c.fillStyle = bg; c.fillRect(7, 7, w - 14, h - 14)
    c.fillStyle = fg; c.font = `bold 60px ${GOTHIC}`; c.textAlign = 'center'; c.textBaseline = 'middle'
    const ch = [...text]; ch.forEach((k, i) => c.fillText(k, w / 2, 12 + (i + 0.5) * (h - 24) / ch.length))
    for (let i = 0; i < 7; i++) { c.fillStyle = '#2a2622'; const x = rnd3() * w, y = rnd3() * h; c.beginPath(); c.arc(x, y, 1.5 + rnd3() * 4, 0, 7); c.fill() }   // chips
    weather(c, w, h, 0.7)
  })
}
export const ENAMEL_WORDS = ['たばこ', '米', '薬', '時計', '理容', '化粧品', '酒', '呉服', '茶', '洋品', '電器', '自転車']

// lit sign boxes for dusk (generic words): a box face that glows
export function litBoxTexture(text) {
  const [bg, fg] = pick3([['#f6f1e0', '#b0201a'], ['#c4231b', '#fff6e4'], ['#f6f1e0', '#1d3e8f'], ['#1a1a1a', '#f6d23a'], ['#f2e6c8', '#3a2a1a']])
  return canvasTexture(96, 320, (c, w, h) => {
    c.fillStyle = bg; c.fillRect(0, 0, w, h); c.strokeStyle = 'rgba(0,0,0,.35)'; c.lineWidth = 6; c.strokeRect(3, 3, w - 6, h - 6)
    c.fillStyle = fg; c.font = `bold 58px ${GOTHIC}`; c.textAlign = 'center'; c.textBaseline = 'middle'
    const ch = [...text]; ch.forEach((k, i) => c.fillText(k, w / 2, (i + 0.5) * h / ch.length))
  })
}
export const LIT_WORDS = ['喫茶', 'スナック', 'パーマ', '食堂', 'やきとり', 'すし', '理容']

// ---- street furniture of the period
const mats = new Map()
const mat = (k, f) => mats.get(k) ?? (mats.set(k, f()), mats.get(k))
// barber pole: a glass cylinder with red, white and blue spirals, a chrome cap and foot (lit at dusk)
export function barberPole(group, x, y0, z) {
  const tex = mat('barber', () => {
    const t = canvasTexture(64, 128, (c, w, h) => {
      c.fillStyle = '#f4f4f0'; c.fillRect(0, 0, w, h)
      for (let k = -4; k < 8; k++) for (const [col, off] of [['#c4231b', 0], ['#1d3e8f', 21]]) {
        c.fillStyle = col; c.beginPath()
        const y = k * 32 + off * 0.75
        c.moveTo(0, y); c.lineTo(w, y + 32); c.lineTo(w, y + 44); c.lineTo(0, y + 12); c.fill()
      }
    })
    return new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.6, roughness: 0.2, name: 'barberPole' })
  })
  const chrome = mat('chrome', () => paint(0xb8bcbe, { rough: 0.25, metal: 0.8, name: 'chrome' }))
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.8, 16), tex); body.position.set(x, y0 + 1.9, z); group.add(body)
  for (const [dy, r] of [[2.33, 0.13], [1.47, 0.13]]) { const cap = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.8, r, 0.08, 16), chrome); cap.position.set(x, y0 + dy, z); group.add(cap) }
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), chrome); ball.position.set(x, y0 + 2.42, z); group.add(ball)
  const br = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.3), chrome); br.position.set(x, y0 + 1.9, z); group.add(br)
}
// round red postbox (the old cylindrical kind: a domed cap, a slot, a small door; no mark)
export function postbox(group, x, y0, z, side) {
  const red = mat('postRed', () => paint(0xb8231a, { rough: 0.45, name: 'postbox', weather: { grime: 0.3, rust: 0.15 } }))
  const dark = mat('postDark', () => paint(0x1e1e1e, { rough: 0.6, name: 'postSlot' }))
  const plate = mat('postPlate', () => new THREE.MeshStandardMaterial({ roughness: 0.5, name: 'postPlate', map: canvasTexture(32, 32, (c, w, h) => {
    c.fillStyle = '#f2f0e8'; c.fillRect(0, 0, w, h); c.fillStyle = '#333'; for (let y = 6; y < h - 4; y += 5) c.fillRect(4, y, w - 8 - (y % 3) * 4, 2)
  }) }))
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 1.15, 18), red); body.position.set(x, y0 + 0.6, z); group.add(body)
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.26, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2), red); dome.position.set(x, y0 + 1.19, z); group.add(dome)
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.05, 18), red); rim.position.set(x, y0 + 1.19, z); group.add(rim)
  const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.29, 0.08, 18), dark); foot.position.set(x, y0 + 0.04, z); group.add(foot)
  const f = -side   // toward the road
  const slot = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.035, 0.2), dark); slot.position.set(x + f * 0.235, y0 + 0.98, z); group.add(slot)
  const pl = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.2), plate); pl.position.set(x + f * 0.243, y0 + 0.7, z); pl.rotation.y = f > 0 ? Math.PI / 2 : -Math.PI / 2; group.add(pl)
}
// green public phone in a small cabinet on a stand
export function publicPhone(group, x, y0, z, side) {
  const green = mat('phoneGreen', () => paint(0x2f7a46, { rough: 0.4, name: 'publicPhone', weather: { grime: 0.3 } }))
  const hood = mat('phoneHood', () => paint(0xd8d6cc, { rough: 0.5, name: 'phoneHood', weather: { grime: 0.4, streaks: 0.3 } }))
  const sign = mat('phoneSign', () => new THREE.MeshStandardMaterial({ roughness: 0.5, name: 'phoneSign', map: canvasTexture(64, 24, (c, w, h) => {
    c.fillStyle = '#f2f0e8'; c.fillRect(0, 0, w, h); c.fillStyle = '#2f7a46'; c.font = `bold 16px ${GOTHIC}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('公衆電話', w / 2, h / 2 + 1)
  }) }))
  const f = -side
  const stand = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.9, 0.4), hood); stand.position.set(x, y0 + 0.45, z); group.add(stand)
  const ph = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.42, 0.26), green); ph.position.set(x, y0 + 1.12, z); group.add(ph)
  const handset = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 0.24), mat('phoneDark', () => paint(0x1f4a2c, { rough: 0.4, name: 'handset' })))
  handset.position.set(x + f * 0.17, y0 + 1.24, z); group.add(handset)
  const top = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.05, 0.5), hood); top.position.set(x, y0 + 1.75, z); group.add(top)
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.85, 0.05), hood); post.position.set(x - f * 0.18, y0 + 1.33, z); group.add(post)
  const sp = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.15), sign); sp.position.set(x + f * 0.255, y0 + 1.65, z); sp.rotation.y = f > 0 ? Math.PI / 2 : -Math.PI / 2; group.add(sp)
}
// tin bucket, a stack of empty bottle crates and a hand-cart by a shop
export function bucket(group, x, y0, z) {
  const tin = mat('tin', () => paint(0x9ea2a2, { rough: 0.4, metal: 0.6, name: 'tinBucket', weather: { rust: 0.3 } }))
  const b = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.12, 0.3, 12, 1, true), tin); b.position.set(x, y0 + 0.15, z); group.add(b)
  const bt = new THREE.Mesh(new THREE.CircleGeometry(0.12, 12).rotateX(-Math.PI / 2), tin); bt.position.set(x, y0 + 0.01, z); group.add(bt)
}
// shopping association flag pair hung on a bracket from a pole, facing along the street
export function flagTexture() {
  const [bg, fg] = pick3([['#c4231b', '#fff6e4'], ['#1d3e8f', '#ffffff'], ['#e6c21c', '#7a1a14'], ['#2a7a46', '#ffffff']])
  return canvasTexture(64, 192, (c, w, h) => {
    c.fillStyle = bg; c.fillRect(0, 0, w, h)
    c.fillStyle = '#f4f0e4'; c.fillRect(0, 0, w, 14)
    c.fillStyle = fg; c.font = `bold 30px ${MINCHO}`; c.textAlign = 'center'; c.textBaseline = 'middle'
    ;['本', '町', '商', '店', '街'].forEach((k, i) => c.fillText(k, w / 2, 34 + i * 33))
    weather(c, w, h, 0.5)
  })
}

// glass sliding doors of an old shop (4 m x 2.7 m, 512 x 346): wooden or aluminium frames with
// small panes and a solid kick panel, a dim warm interior behind, the name in gold on the glass
export function glassDoorFront() {
  const wood = rnd3() < 0.6
  return canvasTexture(512, 346, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h)
    g.addColorStop(0, '#5e4c38'); g.addColorStop(0.4, '#3a2e22'); g.addColorStop(1, '#1c1510')
    c.fillStyle = g; c.fillRect(0, 0, w, h)
    const glow = c.createRadialGradient(w * 0.5, 30, 4, w * 0.5, 30, w * 0.55)
    glow.addColorStop(0, 'rgba(255,214,150,.4)'); glow.addColorStop(1, 'rgba(255,214,150,0)'); c.fillStyle = glow; c.fillRect(0, 0, w, h)
    for (let y = 80; y < h * 0.7; y += 48) {   // shelves of goods, muted
      c.fillStyle = 'rgba(25,18,12,.9)'; c.fillRect(0, y + 34, w, 4)
      for (let x = 4; x < w - 4; x += 8 + rnd3() * 14) { c.fillStyle = `hsl(${20 + rnd3() * 40},${10 + rnd3() * 15}%,${22 + rnd3() * 22}%)`; c.fillRect(x, y + 34 - 8 - rnd3() * 20, 6 + rnd3() * 10, 30) }
    }
    const fc = wood ? '#4a3220' : '#a8aaa6', fd = wood ? '#2e1e12' : '#6e706c'
    const dw = w / 4
    for (let i = 0; i < 4; i++) {
      const x = i * dw
      c.fillStyle = fc; c.fillRect(x, 0, 9, h); c.fillRect(x + dw - 9, 0, 9, h); c.fillRect(x, 0, dw, 10)
      c.fillStyle = wood ? '#5a3c26' : '#9a9c98'; c.fillRect(x, h * 0.72, dw, h * 0.28)   // kick panel
      c.fillStyle = fd; c.fillRect(x, h * 0.72, dw, 4)
      c.fillStyle = fc
      for (let k = 1; k < 3; k++) c.fillRect(x, 10 + k * (h * 0.72 - 10) / 3 - 2, dw, 5)   // glazing bars
      c.fillRect(x + dw / 2 - 2, 10, 4, h * 0.72 - 10)
    }
    // the sky reflected in the upper panes
    const r = c.createLinearGradient(0, 0, 0, h * 0.5); r.addColorStop(0, 'rgba(200,210,225,.35)'); r.addColorStop(1, 'rgba(200,210,225,0)')
    c.fillStyle = r; c.fillRect(0, 0, w, h * 0.72)
    c.fillStyle = 'rgba(214,176,80,.9)'; c.font = `bold 34px ${MINCHO}`; c.textAlign = 'center'; c.textBaseline = 'middle'
    c.fillText(pick3(OLD_NAMES), w / 2, 48)
    if (rnd3() < 0.6) { c.fillStyle = '#f2eee2'; c.fillRect(w * 0.62, h * 0.4, 44, 60); c.fillStyle = '#9a2a1a'; c.font = `bold 13px ${GOTHIC}`; c.fillText('営業中', w * 0.62 + 22, h * 0.4 + 30) }
    for (let i = 0; i < 200; i++) { c.fillStyle = `rgba(50,40,30,${rnd3() * 0.06})`; c.fillRect(rnd3() * w, rnd3() * h, 2, 4) }
  })
}
