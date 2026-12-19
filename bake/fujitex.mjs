// node fujitex.mjs — compute Fuji's town-facing texture (scene/fuji.js) and write it to
// assets/fuji_tex.jpg and docs/assets/fuji_tex.jpg.
import { build } from 'esbuild'
import { resolve, dirname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { mkdirSync, writeFileSync } from 'node:fs'
const here = dirname(fileURLToPath(import.meta.url))
mkdirSync(resolve(here, '.cache'), { recursive: true })
const bundle = resolve(here, '.cache/fujitex.cjs')
await build({
  stdin: { contents: "export { fujiTextureCanvas } from '../scene/fuji.js'", resolveDir: here, loader: 'js' },
  bundle: true, platform: 'node', format: 'cjs', outfile: bundle,
  external: ['@napi-rs/canvas'], nodePaths: [resolve(here, 'node_modules')],
  inject: [resolve(here, 'stubs/globals.js')], logLevel: 'warning',
})
const { fujiTextureCanvas } = await import(pathToFileURL(bundle).href)
const t0 = Date.now()
const c = fujiTextureCanvas()
const jpg = await c.encode('jpeg', 90)
for (const d of ['../assets', '../docs/assets']) { mkdirSync(resolve(here, d), { recursive: true }); writeFileSync(resolve(here, d, 'fuji_tex.jpg'), jpg) }
console.log('fuji_tex.jpg', c.width + 'x' + c.height, (jpg.length / 1024).toFixed(0) + ' KB', ((Date.now() - t0) / 1000).toFixed(1) + ' s')
