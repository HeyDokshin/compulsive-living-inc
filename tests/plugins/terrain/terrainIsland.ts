/**
 * An island as the terrain plugin generates it, for tests: the plugin's own steps with its default config over a
 * world of 128 × 128 × 32. An island of a seed is made once and kept — tests only look at it, never change it.
 */
import { VoxelWorld } from '../../../src/engine/world/VoxelWorld'
import { generateWorld, type WorldGenStep } from '../../../src/engine/world/WorldGen'
import { Config, connect, ponds, rivers, shape, surface, voxels, type TerrainData } from '../../../src/plugins/terrain/gen'

export const cfg = Config.parse({})

/** The size of the world the islands are made in (chunks of 16), and how high it is. */
export const WORLD = { chunksX: 8, chunksZ: 8, height: 32 }
/** Cells across the world, either way. */
export const SIZE = WORLD.chunksX * 16
/** The top of the ground level, where one stands on it: level with the sea. */
export const GROUND = 8

const steps: WorldGenStep[] = [
  { id: 't:shape', order: 100, run: (c) => shape(c, cfg) },
  { id: 't:rivers', order: 200, run: (c) => rivers(c, cfg) },
  { id: 't:ponds', order: 210, run: (c) => ponds(c, cfg) },
  { id: 't:paths', order: 250, run: (c) => connect(c, cfg) },
  { id: 't:surface', order: 300, run: (c) => surface(c, cfg) },
  { id: 't:voxels', order: 400, run: (c) => voxels(c, cfg) },
]

export interface Island {
  world: VoxelWorld
  data: TerrainData
}

const made = new Map<string, Promise<Island>>()

/** The island of a seed (raised land `tier` blocks high: 1 on islands made before 0.50). */
export function island(seed: number, tier = 2): Promise<Island> {
  const key = `${seed}/${tier}`
  let it = made.get(key)
  if (!it) made.set(key, (it = generate(seed, tier)))
  return it
}

async function generate(seed: number, tier: number): Promise<Island> {
  let data: TerrainData | undefined
  const world = new VoxelWorld()
  await generateWorld(world, [...steps, { id: 't:grab', order: 999, run: (c) => void (data = c.data.terrain as TerrainData) }], { seed, ...WORLD, tier })
  return { world, data: data! }
}
