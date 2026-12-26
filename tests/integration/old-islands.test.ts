/**
 * Islands made by the generator of 0.73.1 and before are still played, and today's generator makes other islands of
 * their seeds: what their water is has to come from the island itself. Rivers have fish of their own.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { HeadlessGame } from '../../src/engine/headless/HeadlessGame'
import { ISLAND_SLOT } from '../../src/engine/session/oneIsland'
import { generateWorld, type WorldGenContext } from '../../src/engine/world/WorldGen'
import type { WaterKind } from '../../src/plugins/terrain/gen'
import { clock, goInto, headlessIsland, reload, service } from '../helpers/headlessIsland'
import * as later from '../plugins/terrain/gen090/gen'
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

type Generator = { steps: Array<(c: WorldGenContext) => void>; kindAt: (t: never, i: number) => WaterKind }
const V073: Generator = {
  steps: [old.shape, old.rivers, old.ponds, old.connect, old.surface, old.voxels].map((run) => (c) => run(c, old.Config.parse({}))),
  kindAt: old.waterKindAt,
}
const V090: Generator = { steps: later.STEPS.map((run) => (c) => run(c, later.Config.parse({}))), kindAt: later.waterKindAt }

/** The island of the game made anew by an older generator; returns what it made of each cell. */
async function makeOld(g: HeadlessGame, by = V073): Promise<WaterKind[]> {
  const { seed, height, ground, levels, tier } = g.worldConfig
  let made: unknown
  const steps = by.steps.map((run, i) => ({ id: `old:${i}`, order: i, run }))
  const grab = { id: 'old:grab', order: 99, run: (c: WorldGenContext) => void (made = c.data.terrain) }
  // (128×128: islands were of that size until 0.94)
  const report = await generateWorld(g.world.island, [...steps, grab], { seed, chunksX: 8, chunksZ: 8, height, ground, levels, tier, sea: g.world.sea })
  expect(report.steps.filter((s) => s.error)).toEqual([])
  return Array.from({ length: 128 * 128 }, (_, i) => by.kindAt(made as never, i))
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

describe('an island made before 0.94', () => {
  // (a river of 37 never got to the sea)
  it.each([1, 37, 20240])(
    'island %i stays block for block and in size what it was; its water is known without being in the save, and it has no zones',
    async (seed) => {
      const g = await headlessIsland(seed)
      const made = await makeOld(g, V090)
      const blocks = () => g.world.island.chunks.map((c) => Array.from(c.data, (n) => g.world.island.palette.id(n)))
      const before = blocks()
      await forgetWater(g) // as 0.74 … 0.89 saved it
      await g.sessions.load()
      expect(g.world.island.sizeX).toBe(128)
      expect(blocks()).toEqual(before)
      const { wrong, river } = compare(made, kindsOf(g))
      expect(river).toBeGreaterThan(20)
      expect(wrong).toEqual({})
      const zones = service(g, 'terrain:zones')
      expect(zones.zoneAt(64, 64)).toBeNull()
      expect(zones.landmarks()).toEqual([])
    },
    60_000,
  )
})

describe('an island of today', () => {
  it('keeps its water, its zones and its landmarks in the save', async () => {
    const g = await headlessIsland(20240)
    const zones = service(g, 'terrain:zones')
    const { sizeX, sizeZ } = g.world.island
    const map = () => Array.from({ length: sizeX * sizeZ }, (_, i) => zones.zoneAt(i % sizeX, Math.floor(i / sizeX)))
    const [water, places, marks] = [kindsOf(g), map(), [...zones.landmarks()]]
    expect(places[sizeX / 2 + (sizeX * sizeZ) / 2]).toBe('green')
    expect(new Set(places).size).toBeGreaterThan(6)
    expect(zones.zoneAt(-1, 4)).toBeNull()
    expect(marks.length).toBeGreaterThan(1)
    await reload(g)
    expect(compare(water, kindsOf(g)).wrong).toEqual({})
    expect(map()).toEqual(places)
    expect(zones.landmarks()).toEqual(marks)
  }, 60_000)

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
