/**
 * The island goes on while the player is in a room (`api.world` is the room's own small world then): a morning that
 * comes indoors, and a save made indoors and opened later, do to the island what they would have done outdoors.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { allWith, go, HOME, kept, lawn, player, reopen, wholeIsland, type Whole } from '../helpers/wholeIsland'

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 5, 1, 12))
})
afterEach(() => void vi.useRealTimers())

/** The day (of June 2026) the game is opened on next. */
const onDay = (day: number) => void vi.setSystemTime(new Date(2026, 5, day, 12))
const spots = (g: Whole, part: string) => allWith(g, part).map((e) => [e.transform.x, e.transform.z])
const homes = (g: Whole) => allWith(g, 'villagerHome')
const MID = 80

describe('a day that begins in the house', () => {
  /** Where those who came within `days` settled. */
  const newcomers = async (seed: number, room: string | null, live: (g: Whole) => void | Promise<void>) => {
    const g = await wholeIsland(seed)
    g.tick(20)
    const before = new Set(homes(g).map((h) => h.villagerHome!.id))
    if (room) go(g, room)
    await live(g)
    expect(g.interiors.current).toBe(room)
    return homes(g)
      .filter((h) => !before.has(h.villagerHome!.id))
      .map((h) => ({ x: h.transform.x, z: h.transform.z }))
  }
  const about = (l: Array<{ x: number; z: number }>) => {
    expect(l.length).toBeGreaterThan(1)
    // (a home goes up 10 to 44 cells from the middle of the island)
    for (const p of l) expect(Math.hypot(p.x - MID, p.z - MID)).toBeLessThan(47)
    expect(l.some((p) => p.x > MID || p.z > MID)).toBe(true)
  }

  it.each([7, 12345])(
    'newcomers settle about the middle of the island (seed %i)',
    async (seed) => {
      const live = (g: Whole) => g.days(12, 5)
      const out = await newcomers(seed, null, live)
      const inside = await newcomers(seed, HOME, live)
      about(out)
      about(inside)
      // (who comes is up to chance, a couple more or less)
      expect(inside.length).toBeGreaterThanOrEqual(out.length - 2)
    },
    120_000,
  )

  it('so do those who came while the game was closed, saved in the house', async () => {
    const live = async (g: Whole) => {
      await g.sessions.save()
      onDay(9)
      await g.sessions.load()
    }
    const come = await newcomers(7, HOME, live)
    about(come)
    expect(come.length).toBeGreaterThan(2)
  }, 60_000)

  it('a tourist stands by the middle of the island', async () => {
    const g = await wholeIsland(4242)
    g.tick(20)
    const rating = g.services.get('rating:island') as { now(): { stars: number } }
    rating.now = () => ({ stars: 8 }) // an island people come to look at
    go(g, HOME)
    g.days(1, 5)
    const [at] = spots(g, 'tourist')
    expect(Math.hypot(at![0]! - MID, at![1]! - MID)).toBeLessThan(24)
  }, 60_000)

  it('the fountain paid for goes up by the plaza, and the pier when the player comes out', async () => {
    type Quests = { projects: Record<string, { state: string; day: number }> }
    const g = await wholeIsland(4242)
    go(g, HOME)
    const day = g.time.now().dayIndex + 1
    onDay(2)
    await reopen(g, (d) => {
      ;(d.plugins.quests!.data as Quests).projects = { 'quests:fountain': { state: 'funded', day }, 'quests:pier': { state: 'funded', day } }
    })
    expect(g.interiors.current).toBe(HOME)
    const [fountain] = spots(g, 'fountain')
    expect(Math.hypot(fountain![0]! - MID, fountain![1]! - MID - 6)).toBeLessThan(20)
    expect(kept<Quests>(g, 'quests').projects['quests:pier']!.state).toBe('funded')
    go(g, null)
    expect(kept<Quests>(g, 'quests').projects['quests:pier']!.state).toBe('built')
    expect(spots(g, 'fountain')).toHaveLength(1)
  }, 60_000)

  /** How many flowers come up overnight in a watered bed. */
  const bred = async (room: string | null, night: (g: Whole) => void | Promise<void>) => {
    const g = await wholeIsland(5)
    const at = lawn(g, 5)
    const like = allWith(g, 'flower')[0]!.flower!
    for (const [i, j] of [
      [1, 1],
      [2, 1],
      [1, 2],
      [2, 2],
      [3, 3],
      [2, 3],
      [3, 2],
    ] as const)
      // prettier-ignore
      g.entities.spawn({
        transform: { x: at.x + i + 0.5, y: at.y, z: at.z + j + 0.5, rotY: 0 },
        flower: { species: like.species, color: like.color, watered: g.time.now().dayIndex, tended: g.time.now().dayIndex, planted: 0, wild: false },
      })
    const bed = () => allWith(g, 'flower').filter(({ transform: t }) => t.x > at.x - 1 && t.x < at.x + 6 && t.z > at.z - 1 && t.z < at.z + 6)
    const planted = bed().length
    if (room) go(g, room)
    await night(g)
    expect(g.interiors.current).toBe(room)
    for (const e of bed()) expect(e.transform.y).toBe(at.y)
    return bed().length - planted
  }
  it('watered flowers breed, played through or loaded the next morning', async () => {
    const awake = (g: Whole) => g.days(1, 5)
    const loaded = async (g: Whole) => {
      await g.sessions.save()
      onDay(2)
      await g.sessions.load()
    }
    const out = await bred(null, awake)
    expect(out).toBeGreaterThan(0)
    expect(await bred(HOME, awake)).toBe(out)
    expect(await bred(HOME, loaded)).toBeGreaterThan(0)
  }, 120_000)

  it('nothing is put in a hole dug on the island', async () => {
    const g = await wholeIsland(5)
    const at = lawn(g, 5)
    const [x, z] = [at.x + 2, at.z + 2]
    const holes = g.services.get('tools:holes') as { dig(x: number, y: number, z: number): boolean }
    expect(holes.dig(x, at.y - 1, z)).toBe(true)
    // (nobody walks into it: the rule a place is looked for by)
    const inHole = () => g.hooks.run('movement:blocked', false, { x, y: at.y - 1, z })
    expect(inHole()).toBe(true)
    go(g, HOME)
    expect(inHole()).toBe(true)
    expect(g.placement.fits(x, z, { anywhere: true })).toBe(null)
  }, 60_000)
})

describe('a save made in the house', () => {
  it('has the buildings it lacks put up where an island opened outdoors has them', async () => {
    const parts = ['museum', 'office', 'shopStall', 'sellBox', 'questBoard', 'home']
    const sited = async (room: string | null) => {
      onDay(1)
      const g = await wholeIsland(7)
      if (room) go(g, room)
      await reopen(g, (d) => void (d.entities = d.entities.filter((e) => !parts.some((p) => p in e.components))))
      expect(g.interiors.current).toBe(room)
      return parts.map((p) => [p, ...spots(g, p)])
    }
    const out = await sited(null)
    for (const [part, ...at] of out) expect([part, at.length]).toEqual([part, 1])
    expect(await sited(HOME)).toEqual(out)
  }, 120_000)

  it('keeps the paths worn by walking', async () => {
    const g = await wholeIsland(5)
    g.tick(30)
    const at = lawn(g, 5)
    const wear = () => (g.services.get('trails:wear') as { at(x: number, z: number): number }).at(at.x + 2, at.z + 2)
    const t = player(g).transform
    for (let i = 0; i < 90; i++) {
      Object.assign(t, { x: at.x + 1.5 + (i % 3), y: at.y, z: at.z + 2.5 })
      g.tick()
    }
    const worn = wear()
    expect(worn).toBeGreaterThan(0.3)
    go(g, HOME)
    await reopen(g)
    // written again before anybody went out: still the island's record
    const { sizeX, wear: runs } = kept<{ sizeX: number; wear: string }>(g, 'trails')
    expect({ sizeX, empty: runs === '' }).toEqual({ sizeX: 160, empty: false })
    await reopen(g)
    go(g, null)
    g.tick(5)
    expect(wear()).toBeCloseTo(worn, 1)
  }, 60_000)
})
