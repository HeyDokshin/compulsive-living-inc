/**
 * The island goes on while the player is in a room (`api.world` is the room's own small world then): a morning that
 * comes indoors, and a save made indoors and opened later, do to the island what they would have done outdoors.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { allWith, go, HOME, kept, reopen, wholeIsland, type Whole } from '../helpers/wholeIsland'

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 5, 1, 12))
})
afterEach(() => void vi.useRealTimers())

/** The day (of June 2026) the game is opened on next. */
const onDay = (day: number) => void vi.setSystemTime(new Date(2026, 5, day, 12))
const spots = (g: Whole, part: string) => allWith(g, part).map((e) => [e.transform.x, e.transform.z])
const homes = (g: Whole) => allWith(g, 'villagerHome')
const MID = 64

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
      expect(inside.length).toBeGreaterThanOrEqual(out.length - 1)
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
})
