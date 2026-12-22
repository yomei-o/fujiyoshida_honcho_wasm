// node check.mjs [out-dir] — open docs/ in headless Chromium with WebGL and WebGPU switched
// off, wait for the scene, then save screenshots: the start, after walking down the slope, and
// at the crossing. Run it through build/lowpri.sh (one core, idle) on a shared machine.
//   CHROME=<path to chrome.exe>  QUERY='?st&scale=0.5'
import { chromium } from 'playwright-core'
import { createServer } from 'node:http'
import { readFile, mkdir } from 'node:fs/promises'
import { resolve, dirname, extname } from 'node:path'
import { fileURLToPath } from 'node:url'
const here = dirname(fileURLToPath(import.meta.url))
const docs = resolve(here, '../docs')
const out = resolve(process.argv[2] ?? resolve(here, '../.cache/check'))
await mkdir(out, { recursive: true })
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.jpg': 'image/jpeg' }
const server = createServer(async (req, res) => {
  const p = resolve(docs, '.' + decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html'))
  let body
  try { body = await readFile(p) } catch { res.writeHead(404); res.end(); return }
  res.writeHead(200, { 'content-type': types[extname(p)] ?? 'application/octet-stream' }); res.end(body)
}).listen(0, '127.0.0.1')
await new Promise(r => server.once('listening', r))
const url = process.env.URL ?? `http://127.0.0.1:${server.address().port}/${process.env.QUERY ?? '?st&scale=0.5&fps=4'}`
// CHROME=<path> to use an installed Chrome; otherwise Playwright's own Chromium
const browser = await chromium.launch({ ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}), headless: true,
  args: ['--disable-gpu', '--disable-webgl', '--disable-3d-apis', '--disable-webgpu'] })
const kill = setTimeout(() => { console.log('timeout'); browser.close(); server.close(); process.exit(2) }, 600000)
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: +(process.env.DSF ?? 1) })
  page.on('console', m => { if (!/No available adapters/.test(m.text())) console.log('[page]', m.type(), m.text()) })
  page.on('pageerror', e => console.log('[pageerror]', e.message))
  const gl = await page.evaluate(() => ({ webgl: !!document.createElement('canvas').getContext('webgl'),
    webgl2: !!document.createElement('canvas').getContext('webgl2'), webgpu: !!navigator.gpu }))
  console.log('APIs available:', JSON.stringify(gl))
  const t0 = Date.now()
  await page.goto(url)
  await page.waitForFunction(() => document.body.classList.contains('ready') || document.body.classList.contains('failed'), null, { timeout: 500000, polling: 500 })
  console.log('ready after', ((Date.now() - t0) / 1000).toFixed(1), 's', await page.evaluate(() => document.body.className + ' | ' + (document.getElementById('status')?.textContent ?? '(no #status)') + ' | ' + location.href))
  if (await page.evaluate(() => document.body.classList.contains('failed'))) throw Error('page failed')
  const step = async (what, f) => { const t = Date.now(); await f(); console.log('  step', what, ((Date.now() - t) / 1000).toFixed(1) + 's') }
  await step('frames', () => page.waitForFunction(() => (window.__frames ?? 0) > 20, null, { timeout: 120000, polling: 500 }))
  await step('shot start', () => page.screenshot({ path: resolve(out, 'start.png'), timeout: 60000 }))
  console.log(await page.evaluate(() => document.getElementById('engine').textContent))
  // Walk down the slope toward the crossing (W held for 8 s), then look at the result.
  await step('walk', async () => { await page.keyboard.down('KeyW'); await page.waitForTimeout(20000); await page.keyboard.up('KeyW'); await page.waitForTimeout(4000) })
  await step('shot walked', () => page.screenshot({ path: resolve(out, 'walked.png'), timeout: 60000 }))
} finally {
  clearTimeout(kill)
  await browser.close(); server.close()
}
