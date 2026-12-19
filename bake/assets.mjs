// node assets.mjs — copy what the page fetches into docs/: the surface albedo textures.
import { copyFileSync, mkdirSync, readdirSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
const here = dirname(fileURLToPath(import.meta.url))
const src = resolve(here, '../assets/tex'), dst = resolve(here, '../docs/assets/tex')
mkdirSync(dst, { recursive: true })
for (const f of readdirSync(src)) if (f.endsWith('_diff.jpg')) copyFileSync(resolve(src, f), resolve(dst, f))
console.log('copied textures to docs/assets/tex')
