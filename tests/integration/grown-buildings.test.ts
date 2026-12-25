/**
 * The shop, the island office and the lighthouse stand on bigger plots than they did (proportions: their doors
 * are 120 % of the player). On a new island they stand clear of each other; on an island saved when they were
 * small they grow where they stood, or go to the nearest free place.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { GamePlugin } from '../../src/engine/Game'
import { headless, type HeadlessGame } from '../../src/engine/headless/HeadlessGame'
import type { Entity } from '../../src/engine/types'

const plugins = Object.values(import.meta.glob<{ default: GamePlugin }>('../../src/plugins/*/index.{ts,tsx}', { eager: true })).map((m) => m.default)
const contentFiles = import.meta.glob<string>('../../content/**/*.json5', { eager: true, query: '?raw', import: 'default' })
const configFiles = import.meta.glob<string>('../../config/*.json5', { eager: true, query: '?raw', import: 'default' })
const island = (seed: number) => headless({ plugins, contentFiles, configFiles, island: { seed } })

type Built = Entity & { transform: NonNullable<Entity['transform']>; blocker: { w: number; d: number; h: number } }
const all = (game: HeadlessGame) => game.entities.world.entities as Entity[]
const one = (game: HeadlessGame, component: string): Built => {
  const found = all(game).filter((e) => (e as Record<string, unknown>)[component] && e.transform && !game.interiors.roomAt(e.transform.x, e.transform.z))
  expect(found, component).toHaveLength(1)
  return found[0] as Built
}
const plot = (e: Built) => {
  const x = Math.round(e.transform.x - e.blocker.w / 2)
  const z = Math.round(e.transform.z - e.blocker.d / 2)
  return { x, z, x1: x + e.blocker.w, z1: z + e.blocker.d }
}
/** Blockers on the island whose cells a building's plot takes (other than itself). */
const under = (game: HeadlessGame, b: Built) => {
  const p = plot(b)
  return all(game).filter((e) => {
    if (e === b || !e.blocker || !e.transform || game.interiors.roomAt(e.transform.x, e.transform.z)) return false
    const w = e.blocker.w ?? 1
    const d = e.blocker.d ?? 1
    const x = e.transform.x - w / 2
    const z = e.transform.z - d / 2
    return x < p.x1 && x + w > p.x && z < p.z1 && z + d > p.z
  })
}

let errors: ReturnType<typeof vi.spyOn>
beforeEach(() => {
  errors = vi.spyOn(console, 'error').mockImplementation(() => undefined)
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 5, 1, 12))
})
afterEach(() => {
  errors.mockRestore()
  vi.useRealTimers()
})

for (const seed of [7, 4242, 20260101])
  it(`seed ${seed}: the shop is 7 × 5, the office 7 × 6, the lighthouse on five cells of its cape, nothing under them`, async () => {
    const game = await island(seed)
    game.tick(50)
    const shop = one(game, 'shopStall')
    const office = one(game, 'office')
    const tower = one(game, 'lighthouse')
    expect([shop.blocker.w, shop.blocker.d]).toEqual([7, 5])
    expect([office.blocker.w, office.blocker.d]).toEqual([7, 6])
    // the capes are narrow: the tower and its annex stand on five cells, the stones about them lie beyond (some in the sea)
    expect(tower.blocker.w).toBe(5)
    expect(tower.blocker.d).toBe(tower.blocker.w)
    for (const b of [shop, office, tower]) expect(under(game, b).map((e) => e.name ?? e.model?.ref)).toEqual([])
    // every house on the island keeps two cells from every other
    const houses = all(game).filter(
      (e) => e.blocker && e.transform && (e.blocker.w ?? 1) * (e.blocker.d ?? 1) > 1 && !game.interiors.roomAt(e.transform.x, e.transform.z),
    ) as Built[]
    expect(houses.length).toBeGreaterThan(4)
    for (const b of houses) {
      const ring = { ...b, blocker: { ...b.blocker, w: b.blocker.w + 4, d: b.blocker.d + 4 } } as Built
      const close = under(game, ring).filter((e) => e !== b && (e.blocker!.w ?? 1) * (e.blocker!.d ?? 1) > 1)
      expect(
        close.map((e) => e.name ?? e.model?.ref),
        b.name ?? b.model?.ref,
      ).toEqual([])
    }
    expect(errors).not.toHaveBeenCalled()
  }, 60_000)

/** An island as the release before made it: a 3 × 2 stall, a 4 × 4 office, a 3 × 3 lighthouse, the museum anywhere. */
const OLD: Record<string, string> = {
  '/config/shop.json5': '{ width: 3, depth: 2 }',
  '/config/administration.json5': '{ width: 4, depth: 4 }',
  '/config/lighthouse.json5': '{ site: { plots: { ruin: [3], tower: [3] } } }',
  '/config/museum.json5': '{ clearance: 0 }',
}
it.each([7, 4242, 20260101, 1, 42, 99])(
  'island %i saved with the small stall and office: they grow near where they stood, on nothing',
  async (seed) => {
    const game = await headless({ plugins, contentFiles, configFiles: { ...configFiles, ...OLD }, island: { seed } })
    game.tick(50)
    const was = { shopStall: one(game, 'shopStall'), office: one(game, 'office') }
    expect([was.shopStall.blocker.w, was.shopStall.blocker.d]).toEqual([3, 2])
    expect([was.office.blocker.w, was.office.blocker.d]).toEqual([4, 4])
    const front = { shopStall: plot(was.shopStall), office: plot(was.office) }
    expect(await game.sessions.save()).not.toBeNull()
    for (const path of Object.keys(OLD)) game.config.setFileData(/config\/(\w+)\.json5$/.exec(path)![1]!, {})
    await game.sessions.load()
    game.tick(50)
    const sizes = { shopStall: [7, 5], office: [7, 6] } as const
    for (const component of ['shopStall', 'office'] as const) {
      const b = one(game, component)
      expect([b.blocker.w, b.blocker.d], component).toEqual(sizes[component])
      // its door is a few steps from where it was at most: the paths that led to it still do
      const now = plot(b)
      const old = front[component]
      const moved = Math.max(Math.abs((now.x + now.x1) / 2 - (old.x + old.x1) / 2), Math.abs(now.z1 - old.z1))
      // (its middle shifts by half of what it grew by, too)
      expect(moved, `${component} moved`).toBeLessThanOrEqual((CROWDED[seed] ?? NEAR) + (now.x1 - now.x - (old.x1 - old.x)) / 2)
      expect(
        under(game, b).map((e) => e.name ?? e.model?.ref),
        component,
      ).toEqual([])
      // …and not close up to another building: two cells between them at least
      const ring = { ...b, blocker: { ...b.blocker, w: b.blocker.w + 4, d: b.blocker.d + 4 } } as Built
      const touching = under(game, ring).filter((e) => e !== b && (e.blocker!.w ?? 1) * (e.blocker!.d ?? 1) > 1)
      expect(
        touching.map((e) => e.name ?? e.model?.ref),
        `${component} touches`,
      ).toEqual([])
    }
    expect(errors).not.toHaveBeenCalled()
  },
  60_000,
)
/** How far a grown building's door may end up from where it was (cells). */
const NEAR = 12
/** Islands whose middle is built up too closely for that: there the shop goes as far as it must to stand two cells from its neighbours. */
const CROWDED: Record<number, number> = { 4242: 24 }

it('a grown building that has no room where it stood goes to the nearest free place', async () => {
  const game = await island(4242)
  game.tick(50)
  const shop = one(game, 'shopStall')
  const was = plot(shop)
  shop.transform.x += (shop.blocker.w - 3) / 2
  shop.transform.z += (shop.blocker.d - 2) / 2
  shop.blocker = { ...shop.blocker, w: 3, d: 2 }
  game.blockers.update(shop)
  // something of the player's stands where the shop would grow to: behind it, on the left
  game.entities.spawn({ name: 'bench', transform: { x: was.x + 0.5, y: shop.transform.y, z: was.z + 0.5, rotY: 0 }, blocker: { w: 1, d: 1, h: 1 } } as Entity)
  expect(await game.sessions.save()).not.toBeNull()
  await game.sessions.load()
  game.tick(50)
  const grown = one(game, 'shopStall')
  expect([grown.blocker.w, grown.blocker.d]).toEqual([7, 5])
  expect(plot(grown)).not.toEqual(was)
  expect(under(game, grown).map((e) => e.name)).toEqual([])
  expect(all(game).some((e) => e.name === 'bench')).toBe(true)
}, 60_000)

it('a shop and an office with no room to grow anywhere are drawn as small as the plots they keep, and as big as now once there is room', async () => {
  const game = await headless({ plugins, contentFiles, configFiles: { ...configFiles, ...OLD }, island: { seed: 7 } })
  game.tick(50)
  // the player's things all over the island, a few steps from each other: no place for a big house among them
  const { sizeX, sizeZ } = game.world.island
  const put = (x: number, z: number, floor?: number) => {
    const y = game.placement.fits(x, z, { anywhere: true }) ?? floor
    if (y !== undefined) game.entities.spawn({ name: 'bench', transform: { x: x + 0.5, y, z: z + 0.5, rotY: 0 }, blocker: { w: 1, d: 1, h: 1 } } as Entity)
  }
  const free = () => game.placement.find({ x: sizeX / 2, z: sizeZ / 2 }, { w: 7, d: 5 }, 0)
  let things = 0
  for (let at = free(); at && things < 400; at = free(), things++) put(at.x + 3, at.z + 2, at.y)
  expect(free()).toBeNull()
  for (const b of [one(game, 'shopStall'), one(game, 'office')]) {
    const p = plot(b)
    for (let x = p.x - 1; x <= p.x1; x++) for (let z = p.z - 1; z <= p.z1; z++) if (x < p.x || x >= p.x1 || z < p.z || z >= p.z1) put(x, z)
  }
  const load = async () => {
    expect(await game.sessions.save()).not.toBeNull()
    for (const path of Object.keys(OLD)) game.config.setFileData(/config\/(\w+)\.json5$/.exec(path)![1]!, {})
    await game.sessions.load()
    game.tick(50)
  }
  /** How big the model is drawn (its longest side, in blocks: see `ModelLibrary.createVoxel`), of how big it is made. */
  const share = (b: Built) => {
    const def = game.registries.get('models').get(b.model!.ref!) as unknown as { scale: number }
    return (b.model!.scale ?? def.scale) / def.scale
  }
  await load()
  const small = { shop: one(game, 'shopStall'), office: one(game, 'office') }
  expect([small.shop.blocker.w, small.shop.blocker.d, small.office.blocker.w, small.office.blocker.d]).toEqual([3, 2, 4, 4]) // (stuck, both)
  expect(share(small.shop)).toBeCloseTo(2 / 5) // of 7 × 5 on 3 × 2
  expect(share(small.office)).toBeCloseTo(4 / 7) // of 7 × 6 on 4 × 4
  // still as small after another load
  await load()
  expect(share(one(game, 'shopStall'))).toBeCloseTo(2 / 5)

  for (const e of all(game).filter((x) => x.name === 'bench')) game.entities.despawn(e)
  await load()
  for (const [component, size] of [
    ['shopStall', [7, 5]],
    ['office', [7, 6]],
  ] as const) {
    const b = one(game, component)
    expect([b.blocker.w, b.blocker.d], component).toEqual(size)
    expect(share(b), component).toBe(1)
  }
}, 120_000)

it.each([7, 4242, 20260101, 1, 42, 12345])(
  'island %i: no building stands before the door of the shop or the office',
  async (seed) => {
    const game = await island(seed)
    game.tick(50)
    for (const [component, rows] of [
      ['shopStall', 3],
      ['office', 2],
    ] as const) {
      const b = one(game, component)
      const p = plot(b)
      // the cells before its front (+z), as wide as the building
      const before = { ...b, transform: { ...b.transform, z: p.z1 + rows / 2 }, blocker: { ...b.blocker, d: rows } } as Built
      const big = under(game, before).filter((e) => e !== b && (e.blocker!.w ?? 1) * (e.blocker!.d ?? 1) > 1)
      expect(
        big.map((e) => e.name ?? e.model?.ref),
        `${component} on island ${seed}`,
      ).toEqual([])
    }
  },
  60_000,
)

it('a neighbour who built a timber house before it was kept for the player lives in the wharf house', async () => {
  const game = await island(7)
  game.tick(50)
  const home = all(game).find((e) => (e as { villagerHome?: unknown }).villagerHome && e.model) as Entity & { villagerHome: { id: string } }
  const office = game.services.get<{ build(id: string): boolean }>('villagers:office')
  expect(office.build(home.villagerHome.id)).toBe(true)
  const house = home.model!.ref
  home.model!.ref = 'villagers:house_timber'
  expect(await game.sessions.save()).not.toBeNull()
  await game.sessions.load()
  game.tick(50)
  const now = all(game).find((e) => (e as { villagerHome?: { id: string } }).villagerHome?.id === home.villagerHome.id)!
  expect(house).toBe('villagers:house_wharf')
  expect(now.model!.ref).toBe('villagers:house_wharf')
}, 60_000)
