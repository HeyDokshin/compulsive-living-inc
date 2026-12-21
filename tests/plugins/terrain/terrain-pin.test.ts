/**
 * The same seed gives the same island, block for block: the generated land, its tiers, water, paths and every
 * block of the world are pinned for a few seeds. A change here means islands made before no longer come out the
 * same from their seed (the water of a loaded island is worked out again from it) — only on purpose.
 */
import { describe, expect, it } from 'vitest'
import { VoxelWorld } from '../../../src/engine/world/VoxelWorld'
import { generateWorld, type WorldGenStep } from '../../../src/engine/world/WorldGen'
import { Config, connect, ponds, rivers, shape, surface, voxels, type TerrainData } from '../../../src/plugins/terrain/gen'

const cfg = Config.parse({})
const steps: WorldGenStep[] = [
  { id: 't:shape', order: 100, run: (c) => shape(c, cfg) },
  { id: 't:rivers', order: 200, run: (c) => rivers(c, cfg) },
  { id: 't:ponds', order: 210, run: (c) => ponds(c, cfg) },
  { id: 't:paths', order: 250, run: (c) => connect(c, cfg) },
  { id: 't:surface', order: 300, run: (c) => surface(c, cfg) },
  { id: 't:voxels', order: 400, run: (c) => voxels(c, cfg) },
]

/** FNV-1a over numbers (each taken as 32 bits). */
function hash(h: number, values: ArrayLike<number>): number {
  for (let i = 0; i < values.length; i++) {
    h ^= values[i]! | 0
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

async function fingerprint(seed: number) {
  let t: TerrainData | undefined
  const world = new VoxelWorld()
  await generateWorld(world, [...steps, { id: 't:grab', order: 999, run: (c) => void (t = c.data.terrain as TerrainData) }], {
    seed,
    chunksX: 8,
    chunksZ: 8,
    height: 32,
    tier: 2,
  })
  const d = t!
  let data = 2166136261
  for (const a of [d.land, d.tier, d.river, d.oceanDistance, d.bridge ?? [], d.stairs ?? []]) data = hash(data, a)
  // blocks by their ids (the numbers of a palette depend on the order blocks were first used in — which is pinned too)
  let blocks = 2166136261
  for (const c of world.chunks) blocks = hash(blocks, c.data)
  const names = hash(
    2166136261,
    Array.from(world.palette.entries().join('|'), (ch) => ch.charCodeAt(0)),
  )
  return { archetype: d.archetype, elevation: d.elevation, land: d.land.reduce((n, v) => n + v, 0), data, blocks, names }
}

describe('the island of a seed', () => {
  it.each([
    [1, { archetype: 'peninsula', elevation: 'coastal_bluffs', land: 6518, data: 1149708922, blocks: 1959480836, names: 1378007824 }],
    [7, { archetype: 'crescent', elevation: 'highland', land: 6506, data: 3530367326, blocks: 654347444, names: 1378007824 }],
    [42, { archetype: 'crescent', elevation: 'ridge', land: 6518, data: 214446010, blocks: 756311647, names: 1378007824 }],
    [20240, { archetype: 'twin', elevation: 'ridge', land: 6572, data: 638915493, blocks: 2077828976, names: 1378007824 }],
  ] as const)('seed %i is the same island as ever', async (seed, pinned) => {
    expect(await fingerprint(seed)).toEqual(pinned)
  })
})
