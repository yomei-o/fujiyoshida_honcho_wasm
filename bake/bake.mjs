// node bake.mjs [out]  — bundle entry.js with the scene modules and run it (default .cache/scene.bin).
import { build } from 'esbuild'
import { resolve, dirname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { mkdirSync } from 'node:fs'

const here = dirname(fileURLToPath(import.meta.url))
mkdirSync(resolve(here, '.cache'), { recursive: true })
const bundle = resolve(here, '.cache/bake.cjs')
await build({
  entryPoints: [resolve(here, 'entry.js')],
  bundle: true, platform: 'node', format: 'cjs', outfile: bundle,
  external: ['@napi-rs/canvas'],
  nodePaths: [resolve(here, 'node_modules')],
  inject: [resolve(here, 'stubs/globals.js')],
  logLevel: 'warning',
})
const out = resolve(process.argv[2] ?? resolve(here, '../.cache/scene.bin'))
mkdirSync(dirname(out), { recursive: true })
const { bake } = await import(pathToFileURL(bundle).href)
await bake(out)
