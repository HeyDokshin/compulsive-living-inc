/**
 * The same seed gives the same island, block for block: the generated land, its tiers, water, bridges, zones and every
 * block of the world are pinned for a few seeds. A change here means islands made before no longer come out the
 * same from their seed (a save keeps its blocks, the kinds of its water and its zones) — only on purpose.
 */
import { describe, expect, it, vi } from 'vitest'
import { island } from './terrainIsland'

vi.setConfig({ testTimeout: 60_000 })

/** FNV-1a over numbers (each taken as 32 bits). */
function hash(h: number, values: ArrayLike<number>): number {
  for (let i = 0; i < values.length; i++) {
    h ^= values[i]! | 0
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

async function fingerprint(seed: number) {
  const { world, data: d } = await island(seed)
  let data = 2166136261
  for (const a of [d.land, d.tier, d.river, d.oceanDistance, d.bridge ?? [], d.plan.zones]) data = hash(data, a)
  // blocks by their ids (the numbers of a palette depend on the order blocks were first used in — which is pinned too)
  let blocks = 2166136261
  for (const c of world.chunks) blocks = hash(blocks, c.data)
  const names = hash(
    2166136261,
    Array.from(world.palette.entries().join('|'), (ch) => ch.charCodeAt(0)),
  )
  return { silhouette: d.plan.silhouette, big: d.plan.landmarks[0]!.kind, land: d.land.reduce((n, v) => n + v, 0), data, blocks, names }
}

describe('the island of a seed', () => {
  it.each([
    [1, { silhouette: 'bay', big: 'ravine', land: 10312, data: 645573664, blocks: 4097014599, names: 1378007824 }],
    [7, { silhouette: 'hook', big: 'lake', land: 10250, data: 1093461516, blocks: 3694393682, names: 1378007824 }],
    [42, { silhouette: 'hook', big: 'ravine', land: 10329, data: 157532104, blocks: 3839410998, names: 1378007824 }],
    [20240, { silhouette: 'lagoon', big: 'lake', land: 11094, data: 111117696, blocks: 1041431712, names: 1378007824 }],
  ] as const)('seed %i is the same island as ever', async (seed, pinned) => {
    expect(await fingerprint(seed)).toEqual(pinned)
  })
})
