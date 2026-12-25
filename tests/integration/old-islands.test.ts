/**
 * Islands made by the generator of 0.73.1 and before are still played, and today's generator makes other islands of
 * their seeds: what their water is has to come from the island itself. Rivers have fish of their own.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { HeadlessGame } from '../../src/engine/headless/HeadlessGame'
import { ISLAND_SLOT } from '../../src/engine/session/oneIsland'
import { generateWorld } from '../../src/engine/world/WorldGen'
import type { TerrainData, WaterKind } from '../../src/plugins/terrain/gen'
import { clock, goInto, headlessIsland, reload, service } from '../helpers/headlessIsland'
import * as old from '../plugins/terrain/oldGen'

beforeEach(() => clock(2026, 5, 1))
afterEach(() => void vi.useRealTimers())

type Kinds = Array<WaterKind | null>

/** What the game says the water of every cell is. */
function kindsOf(g: HeadlessGame): Kinds {
  const { sizeX, sizeZ } = g.world.island
  const water = service(g, 'terrain:water')
  return Array.from({ length: sizeX * sizeZ }, (_, i) => water.kindAt(i % sizeX, Math.floor(i / sizeX)))
}

/** The island of the game made anew by the generator of 0.73.1; returns what it made of each cell. */
async function makeOld(g: HeadlessGame): Promise<WaterKind[]> {
  const { seed, chunksX, chunksZ, height, ground, levels, tier } = g.worldConfig
  const cfg = old.Config.parse({})
  let made: TerrainData | undefined
  const steps = [old.shape, old.rivers, old.ponds, old.connect, old.surface, old.voxels].map((run, i) => ({
    id: `old:${i}`,
    order: i,
    run: (c: Parameters<typeof run>[0]) => run(c, cfg),
  }))
  const grab = { id: 'old:grab', order: 99, run: (c: Parameters<typeof old.shape>[0]) => void (made = c.data.terrain as TerrainData) }
  const report = await generateWorld(g.world.island, [...steps, grab], { seed, chunksX, chunksZ, height, ground, levels, tier, sea: g.world.sea })
  expect(report.steps.filter((s) => s.error)).toEqual([])
  return Array.from(made!.land, (_, i) => old.waterKindAt(made!, i))
}

/** The save as an older version left it: nothing in it of what terrain keeps. */
async function forgetWater(g: HeadlessGame): Promise<void> {
  await g.sessions.save()
  const data = (await g.sessions.storage.read(ISLAND_SLOT))!
  delete data.plugins.terrain
  await g.sessions.storage.write(data)
}

/** Cells whose water is not what it was made, by what became of them; and how many river cells there are. */
function compare(made: Kinds, now: Kinds) {
  const wrong: Record<string, number> = {}
  let river = 0
  now.forEach((kind, i) => {
    if (kind && made[i] === 'river') river++
    if (kind && kind !== made[i]) wrong[`${made[i]} → ${kind}`] = (wrong[`${made[i]} → ${kind}`] ?? 0) + 1
  })
  return { wrong, river }
}

describe('an island made before 0.74', () => {
  // (the bridges of 1407 and 1925 cut a river off from the sea)
  it.each([1, 7, 42, 20240, 555, 1407, 1925])(
    'the water of island %i is what it was made',
    async (seed) => {
      const g = await headlessIsland(seed)
      const made = await makeOld(g)
      await forgetWater(g)
      await g.sessions.load()
      const { wrong, river } = compare(made, kindsOf(g))
      expect(river).toBeGreaterThan(20)
      expect(wrong).toEqual({})
    },
    60_000,
  )

  it('also when it was saved in a room, and from then on the save keeps it', async () => {
    const g = await headlessIsland(42)
    const made = await makeOld(g)
    goInto(g, 'house:home')
    await forgetWater(g)
    await g.sessions.load()
    expect(g.interiors.current).toBe('house:home')
    await reload(g) // (saved again before one has been outside)
    goInto(g, null)
    const { wrong, river } = compare(made, kindsOf(g))
    expect(river).toBeGreaterThan(20)
    expect(wrong).toEqual({})
  }, 60_000)
})

describe('an island of today', () => {
  it.each([1, 20240])(
    'the water of island %i stays what it was made, with or without it in the save',
    async (seed) => {
      const g = await headlessIsland(seed)
      const made = kindsOf(g)
      expect(made.filter((k) => k === 'river').length).toBeGreaterThan(20)
      await reload(g)
      expect(compare(made, kindsOf(g)).wrong).toEqual({})
      await forgetWater(g) // as 0.74 … 0.89 saved it
      await g.sessions.load()
      expect(compare(made, kindsOf(g)).wrong).toEqual({})
    },
    60_000,
  )

  it('the save keeps its water whatever the generator makes of the seed later', async () => {
    const g = await headlessIsland(7)
    const made = kindsOf(g)
    g.worldConfig.seed = 8 // the same as a generator that has changed: the seed gives another island
    await reload(g)
    expect(compare(made, kindsOf(g)).wrong).toEqual({})
  }, 60_000)

  it('a new island has its own water, not that of the one before', async () => {
    const g = await headlessIsland(7)
    await reload(g)
    await g.sessions.newGame({ seed: 1 })
    const other = await headlessIsland(1)
    expect(compare(kindsOf(other), kindsOf(g)).wrong).toEqual({})
  }, 60_000)
})
