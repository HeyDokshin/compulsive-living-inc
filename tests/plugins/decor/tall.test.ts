/** A piece says how high it is (`tall`) when it does not go everywhere: under the slopes of a tent there is little room. */
import { readdirSync, readFileSync } from 'node:fs'
import JSON5 from 'json5'
import { expect, it } from 'vitest'
import { ModelDefSchema, RigDefSchema, type ModelDef } from '../../../src/engine/models/defs'
import { ModelLibrary } from '../../../src/engine/models/ModelLibrary'
import { Registry } from '../../../src/engine/registry/Registry'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'

/** Lower than this a thing goes by the wall of any room (content/house/house.levels.json5: the tent's is the lowest). */
const LOW = 1.15

const packs = readdirSync('content').map((pack) => `content/${pack}`)
const read = <T>(file: string): T[] => {
  try {
    const data = JSON5.parse(readFileSync(file, 'utf8')) as T[] | { entries: T[] }
    return Array.isArray(data) ? data : data.entries
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw e
  }
}
interface Piece {
  id: string
  model: string
  layer?: string
  tall?: number
}

/** How high a thing of a .glb pack is (blocks): its longest side is `size` voxels. */
function inPack({ file, node, size }: { file: string; node: string; size: number }, scale: number): number {
  const [pack, name] = file.split(':')
  const glb = readFileSync(`content/${pack}/models/${name}.glb`)
  const doc = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString('utf8')) as {
    nodes: Array<{ name: string; mesh: number }>
    meshes: Array<{ primitives: Array<{ attributes: { POSITION: number } }> }>
    accessors: Array<{ min: number[]; max: number[] }>
  }
  const { min, max } = doc.accessors[doc.meshes[doc.nodes.find((n) => n.name === node)!.mesh]!.primitives[0]!.attributes.POSITION]!
  const sides = max.map((v, i) => v - min[i]!)
  return (sides[1]! / Math.max(...sides)) * size * scale
}

it('is told of every piece as high as a person, and is true', async () => {
  const models = new Registry('models', ModelDefSchema)
  for (const def of packs.flatMap((p) => read<ModelDef>(`${p}/models.json5`))) models.register(ModelDefSchema.parse(def), 'test')
  const lib = new ModelLibrary(createSceneUniforms(), models, new Registry('rigs', RigDefSchema))
  const wrong: string[] = []
  for (const piece of packs.flatMap((p) => read<Piece>(`${p}/decor.pieces.json5`))) {
    if (piece.layer === 'rug' || piece.layer === 'wall') continue
    const def = models.get(piece.model)
    const pack = def?.mesh
    const info = pack ? null : await lib.info(piece.model)
    const high = pack ? inPack(pack, def.scale) : info ? info.size[1] * info.scale : 0
    if (high < LOW ? piece.tall !== undefined : Math.abs((piece.tall ?? 0) - high) > 0.1) wrong.push(`${piece.id}: tall: ${high.toFixed(1)}`)
  }
  lib.dispose()
  expect(wrong).toEqual([])
})
