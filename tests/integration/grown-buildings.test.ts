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
      (e) =>
        e.blocker && !e.blocker.loose && e.transform && (e.blocker.w ?? 1) * (e.blocker.d ?? 1) > 1 && !game.interiors.roomAt(e.transform.x, e.transform.z),
    ) as Built[]
    expect(houses.length).toBeGreaterThan(4)
    for (const b of houses) {
      const ring = { ...b, blocker: { ...b.blocker, w: b.blocker.w + 4, d: b.blocker.d + 4 } } as Built
      const close = under(game, ring).filter((e) => e !== b && !e.blocker!.loose && (e.blocker!.w ?? 1) * (e.blocker!.d ?? 1) > 1)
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
      const touching = under(game, ring).filter((e) => e !== b && !e.blocker!.loose && (e.blocker!.w ?? 1) * (e.blocker!.d ?? 1) > 1)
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

/** The player's things all over the island, a few steps from each other, and round these buildings: no `room` for a bigger one. */
function crowd(game: HeadlessGame, round: Built[], room: { w: number; d: number }) {
  const { sizeX, sizeZ } = game.world.island
  const put = (x: number, z: number, floor?: number) => {
    const y = game.placement.fits(x, z, { anywhere: true }) ?? floor
    if (y !== undefined) game.entities.spawn({ name: 'bench', transform: { x: x + 0.5, y, z: z + 0.5, rotY: 0 }, blocker: { w: 1, d: 1, h: 1 } } as Entity)
  }
  const free = () => game.placement.find({ x: sizeX / 2, z: sizeZ / 2 }, room, 0)
  let things = 0
  for (let at = free(); at && things < 1500; at = free(), things++) put(at.x + (room.w >> 1), at.z + (room.d >> 1), at.y)
  expect(free()).toBeNull()
  for (const b of round) {
    const p = plot(b)
    for (let x = p.x - 1; x <= p.x1; x++) for (let z = p.z - 1; z <= p.z1; z++) if (x < p.x || x >= p.x1 || z < p.z || z >= p.z1) put(x, z)
  }
}
/** A command of the console. */
const run = (game: HeadlessGame, name: string, ...args: string[]) =>
  game.commands
    .all()
    .find((c) => c.name === name)!
    .run(args, {} as never)
/** How big the model is drawn (its longest side, in blocks: see `ModelLibrary.createVoxel`), of how big it is made. */
function shareOf(game: HeadlessGame, b: Built): number {
  const def = game.registries.get('models').get(b.model!.ref!) as unknown as { scale: number }
  return (b.model!.scale ?? def.scale) / def.scale
}

it('a shop and an office with no room to grow anywhere are drawn as small as the plots they keep, and as big as now once there is room', async () => {
  const game = await headless({ plugins, contentFiles, configFiles: { ...configFiles, ...OLD }, island: { seed: 7 } })
  game.tick(50)
  crowd(game, [one(game, 'shopStall'), one(game, 'office')], { w: 7, d: 5 })
  const load = async () => {
    expect(await game.sessions.save()).not.toBeNull()
    for (const path of Object.keys(OLD)) game.config.setFileData(/config\/(\w+)\.json5$/.exec(path)![1]!, {})
    await game.sessions.load()
    game.tick(50)
  }
  const share = (b: Built) => shareOf(game, b)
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
/** The player's house and the neighbours' homes as they were before they grew by a cell. */
const SMALL: Record<string, string> = { '/config/villagers.json5': '{ homeSize: 3 }', '/config/house.json5': '{ size: 4 }' }
const smaller = async (seed: number) => {
  const game = await headless({ plugins, contentFiles, configFiles: { ...configFiles, ...SMALL }, island: { seed } })
  game.tick(50)
  return game
}
const opened = async (game: HeadlessGame) => {
  expect(await game.sessions.save()).not.toBeNull()
  for (const id of ['villagers', 'house']) game.config.setFileData(id, {})
  await game.sessions.load()
}
type Home = Built & { villagerHome: { id: string } }
const homesOf = (game: HeadlessGame) => all(game).filter((e) => (e as Partial<Home>).villagerHome) as Home[]
const bodyOf = (game: HeadlessGame, id: string) => all(game).find((e) => (e as { villager?: { id: string } }).villager?.id === id)!.transform!
/** A bench of the player's on the free cell behind the building, by its left corner: where it would grow to. */
const benchBehind = (game: HeadlessGame, b: Built) => {
  const decor = game.services.get<{
    place(piece: string, variant: string, x: number, z: number, rot: number): Entity | null
    get(id: string): { variants: Array<{ id: string }> }
  }>('decor:pieces')
  const p = plot(b)
  const bench = decor.place('decor:bench', decor.get('decor:bench').variants[0]!.id, p.x - 1, p.z - 1, 0)
  expect(bench).toBeTruthy()
  return { x: bench!.transform!.x, z: bench!.transform!.z }
}
const benches = (game: HeadlessGame) =>
  all(game)
    .filter((e) => (e as { decor?: { piece: string } }).decor?.piece === 'decor:bench' && !game.interiors.roomAt(e.transform!.x, e.transform!.z))
    .map((e) => ({ x: e.transform!.x, z: e.transform!.z }))
/** The mailbox stands a cell to the right of the house, in the first row before it. */
const boxCorner = (house: Built) => ({ x: plot(house).x1 + 1.5, z: plot(house).z1 + 0.5 })

it('houses saved when they were smaller grow where they stood, with their neighbours in and the mailbox in its place', async () => {
  const game = await smaller(4242)
  const house = plot(one(game, 'home'))
  const { x: boxX, z: boxZ } = one(game, 'mailbox').transform
  // one neighbour is at home
  const homes = homesOf(game)
  const inside = homes[0]!.villagerHome.id
  Object.assign(bodyOf(game, inside), { x: homes[0]!.transform.x, z: homes[0]!.transform.z })
  const was = new Map(homes.map((h) => [h.villagerHome.id, plot(h)]))
  await opened(game)
  const now = one(game, 'home')
  expect(plot(now)).toEqual({ x: house.x - 1, z: house.z - 1, x1: house.x1, z1: house.z1 })
  expect(now.model!.size).toEqual([5, 3, 5])
  const box = one(game, 'mailbox').transform
  expect([box.x, box.z]).toEqual([boxX, boxZ])
  for (const h of homesOf(game)) {
    const p = was.get(h.villagerHome.id)!
    expect(plot(h)).toEqual({ x: p.x - 1, z: p.z - 1, x1: p.x1, z1: p.z1 })
    expect(h.model!.size).toEqual([4, 3, 4])
  }
  const home = homesOf(game).find((h) => h.villagerHome.id === inside)!.transform
  expect(bodyOf(game, inside)).toMatchObject({ x: home.x, z: home.z })
}, 60_000)

it.each([6, 16])(
  'island %i: the island’s board or sell box by the house does not make it move: its front and right edges stay',
  async (seed) => {
    const before = { ...OLD, ...SMALL }
    const game = await headless({ plugins, contentFiles, configFiles: { ...configFiles, ...before }, island: { seed } })
    game.tick(50)
    const was = plot(one(game, 'home'))
    expect(await game.sessions.save()).not.toBeNull()
    for (const path of Object.keys(before)) game.config.setFileData(/config\/(\w+)\.json5$/.exec(path)![1]!, {})
    await game.sessions.load()
    const house = one(game, 'home')
    expect(plot(house)).toEqual({ x: was.x - 1, z: was.z - 1, x1: was.x1, z1: was.z1 })
    expect(under(game, house).map((e) => e.name ?? e.model?.ref)).toEqual([])
    expect(errors).not.toHaveBeenCalled()
  },
  60_000,
)

it.each([7, 99, 42])(
  'island %i: a house that would grow over a bench of the player’s goes to a free place near by, and the bench stays',
  async (seed) => {
    const game = await smaller(seed)
    const house = one(game, 'home')
    const home = homesOf(game)[0]!
    const id = home.villagerHome.id
    Object.assign(bodyOf(game, id), { x: home.transform.x, z: home.transform.z })
    const put = [benchBehind(game, house), benchBehind(game, home)]
    const front = { house: plot(house), home: plot(home) }
    await opened(game)
    expect(benches(game)).toEqual(expect.arrayContaining(put))
    const now = { house: one(game, 'home'), home: homesOf(game).find((h) => h.villagerHome.id === id)! }
    expect([now.house.blocker.w, now.home.blocker.w]).toEqual([5, 4])
    for (const k of ['house', 'home'] as const) {
      expect(
        under(game, now[k]).map((e) => e.name ?? e.model?.ref),
        k,
      ).toEqual([])
      expect(Math.max(Math.abs(plot(now[k]).x1 - front[k].x1), Math.abs(plot(now[k]).z1 - front[k].z1)), k).toBeLessThanOrEqual(NEAR)
    }
    // the mailbox went with the house, the neighbour who was in with their home
    const box = one(game, 'mailbox').transform
    const corner = boxCorner(now.house)
    expect(Math.hypot(box.x - corner.x, box.z - corner.z)).toBeLessThan(3)
    expect(bodyOf(game, id)).toMatchObject({ x: now.home.transform.x, z: now.home.transform.z })
    expect(errors).not.toHaveBeenCalled()
  },
  60_000,
)

it('homes and the house with no room to grow are drawn as small as the plots they keep, also when the house gets its next level', async () => {
  const game = await smaller(7)
  crowd(game, [one(game, 'home'), ...homesOf(game)], { w: 3, d: 3 })
  await opened(game)
  const sizes = () => ({
    house: [one(game, 'home').blocker.w, shareOf(game, one(game, 'home'))],
    homes: homesOf(game).map((h) => [h.blocker.w, shareOf(game, h)]),
  })
  expect(homesOf(game).length).toBeGreaterThan(1)
  expect(sizes()).toEqual({ house: [4, 4 / 5], homes: homesOf(game).map(() => [3, 3 / 4]) })
  const tent = one(game, 'home').model!.ref
  await run(game, 'house', 'level', '2')
  expect(one(game, 'home').model!.ref).not.toBe(tent)
  expect(shareOf(game, one(game, 'home'))).toBeCloseTo(4 / 5)

  for (const e of all(game).filter((x) => x.name === 'bench')) game.entities.despawn(e)
  await opened(game)
  expect(sizes()).toEqual({ house: [5, 1], homes: homesOf(game).map(() => [4, 1]) })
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
