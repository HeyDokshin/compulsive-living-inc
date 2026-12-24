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
  it(`seed ${seed}: the shop is 7 × 5, the office 7 × 6, the lighthouse as big as its cape lets it, nothing under them`, async () => {
    const game = await island(seed)
    game.tick(50)
    const shop = one(game, 'shopStall')
    const office = one(game, 'office')
    const tower = one(game, 'lighthouse')
    expect([shop.blocker.w, shop.blocker.d]).toEqual([7, 5])
    expect([office.blocker.w, office.blocker.d]).toEqual([7, 6])
    // the ruin lies wide: on these islands the cape has room for more than the old three cells
    expect([8, 5]).toContain(tower.blocker.w)
    expect(tower.blocker.d).toBe(tower.blocker.w)
    for (const b of [shop, office, tower]) expect(under(game, b).map((e) => e.name ?? e.model?.ref)).toEqual([])
    expect(errors).not.toHaveBeenCalled()
  }, 60_000)

it('an island saved with the small stall and office: they grow, and stand on nothing', async () => {
  const game = await island(4242)
  game.tick(50)
  // as they were saved before: a 3 × 2 stall and a 4 × 4 office, fronts and right edges where the big ones have them
  const shrink = (e: Built, w: number, d: number) => {
    e.transform.x += (e.blocker.w - w) / 2
    e.transform.z += (e.blocker.d - d) / 2
    e.blocker = { ...e.blocker, w, d }
    game.blockers.update(e)
  }
  const before = { shop: plot(one(game, 'shopStall')), office: plot(one(game, 'office')) }
  shrink(one(game, 'shopStall'), 3, 2)
  shrink(one(game, 'office'), 4, 4)
  expect(await game.sessions.save()).not.toBeNull()
  await game.sessions.load()
  game.tick(50)
  const shop = one(game, 'shopStall')
  const office = one(game, 'office')
  expect([shop.blocker.w, shop.blocker.d]).toEqual([7, 5])
  expect([office.blocker.w, office.blocker.d]).toEqual([7, 6])
  // the ground was free (they stood there a moment ago): each is back where it was, front and right edge kept
  expect(plot(shop)).toEqual(before.shop)
  expect(plot(office)).toEqual(before.office)
  for (const b of [shop, office]) expect(under(game, b).map((e) => e.name ?? e.model?.ref)).toEqual([])
  expect(errors).not.toHaveBeenCalled()
}, 60_000)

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
