// Node bake: build the scene and write it as one KCSN file.
import { writeFileSync } from 'node:fs'
import { buildWorld } from './scene.js'
import { walkScene, FileSink } from './export.js'

export async function bake(out) {
  const t0 = Date.now()
  const log = s => console.log(((Date.now() - t0) / 1000).toFixed(1) + 's', s)
  const { scene, animate } = await buildWorld(log)
  const sink = new FileSink()
  const { movers, anim } = await walkScene(scene, animate, sink)
  const bytes = sink.bytes()
  writeFileSync(out, bytes)
  log(`written: ${sink.nMesh} meshes, ${sink.stats.vertices} vertices, ${sink.stats.triangles} triangles, ` +
    `${sink.nTex} textures, ${sink.nMat} materials, ${movers.length} movers, ${anim.length} animated materials, ` +
    `${(bytes.length / 1048576).toFixed(1)} MiB`)
}
