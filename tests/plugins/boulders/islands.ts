/** What the tests of the boulders share: the plugin's own settings, and islands as the terrain plugin makes them. */
import { EngineConfigSchema } from '../../../src/engine/engineConfig'
import { VoxelWorld } from '../../../src/engine/world/VoxelWorld'
import { generateWorld } from '../../../src/engine/world/WorldGen'
import { Config } from '../../../src/plugins/boulders/config'
import { emptyGround } from '../../../src/plugins/boulders/ground'
import type { BoulderRules, Ground, Lay } from '../../../src/plugins/boulders/sites'
import { rockShape } from '../../../src/plugins/boulders/rockShape'
import { Config as Terrain, connect, ponds, rivers, shape, surface, voxels } from '../../../src/plugins/terrain/gen'

const settings = Config.parse({})
const points = Array.from({ length: settings.shapes }, (_, i) => rockShape(i, { ...settings, detail: 1 }).position)
const tr = EngineConfigSchema.parse({}).render.terrain

export const layOf = (seed: number, rules: Partial<BoulderRules> = {}): Lay => ({
  seed,
  rules: { ...settings, ...rules },
  points,
  bank: { lean: tr.bankLean, foot: tr.bankFoot, shoreLean: tr.shoreLean },
})

const cfg = Terrain.parse({})
const steps = [shape, rivers, ponds, connect, surface, voxels].map((run, i) => ({ id: `t:${i}`, order: i, run: (c: never) => run(c, cfg) }))

/** The columns of the island of a seed, nothing standing on it yet. */
export async function islandGround(seed: number, chunks = 8): Promise<Ground> {
  const w = new VoxelWorld()
  await generateWorld(w, steps as never, { seed, chunksX: chunks, chunksZ: chunks, height: 32, ground: 8 })
  const g = emptyGround(w.sizeX, w.sizeZ)
  for (let z = 0; z < w.sizeZ; z++)
    for (let x = 0; x < w.sizeX; x++) {
      const i = x + z * w.sizeX
      let top = w.height
      while (top > 0 && w.getId(x, top - 1, z) === 'air') top--
      let y = top
      while (y > 0 && w.getId(x, y - 1, z) === 'core:water') y--
      g.land[i] = y
      g.water[i] = top > y ? top : 0
      g.sand[i] = w.getId(x, y - 1, z) === 'core:sand' ? 1 : 0
    }
  return g
}
