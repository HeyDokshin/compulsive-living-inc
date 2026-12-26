/**
 * An island as the terrain plugin generates it, for tests: the plugin's own steps with its default config over a
 * world of 160 × 160 × 32 (as `config/world.json5` says). An island of a seed is made once and kept — tests only look at it, never change it.
 */
import { VoxelWorld } from '../../../src/engine/world/VoxelWorld'
import { generateWorld, type WorldGenContext, type WorldGenStep } from '../../../src/engine/world/WorldGen'
import { Config, STEPS, type TerrainData } from '../../../src/plugins/terrain/gen'

export const cfg = Config.parse({})

/** The size of the world the islands are made in (chunks of 16), and how high it is. */
export const WORLD = { chunksX: 10, chunksZ: 10, height: 32 }
/** Cells across the world, either way. */
export const SIZE = WORLD.chunksX * 16
/** The top of the ground level, where one stands on it: level with the sea. */
export const GROUND = 8

const steps: WorldGenStep[] = STEPS.map(({ run, ...s }) => ({ ...s, run: (c) => run(c, cfg) }))

export interface Island {
  world: VoxelWorld
  data: TerrainData
  /** What the steps after the terrain's work with. */
  ctx: WorldGenContext
}

const made = new Map<number, Promise<Island>>()

/** The island of a seed. */
export function island(seed: number): Promise<Island> {
  let it = made.get(seed)
  if (!it) made.set(seed, (it = generate(seed)))
  return it
}

async function generate(seed: number): Promise<Island> {
  let ctx: WorldGenContext | undefined
  const world = new VoxelWorld()
  await generateWorld(world, [...steps, { id: 't:grab', order: 999, run: (c) => void (ctx = c) }], { seed, ...WORLD })
  return { world, data: ctx!.data.terrain as TerrainData, ctx: ctx! }
}
