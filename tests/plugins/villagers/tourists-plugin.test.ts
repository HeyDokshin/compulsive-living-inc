/** Tourists on an island with the real neighbours and stories: who comes, who stays, what is kept. */
import { describe, expect, it } from 'vitest'
import type { Tourists } from '../../../src/plugins/villagers/tourists'
import { file, island } from '../../helpers/storyIsland'

function visited(stars: number | null) {
  const i = island()
  let now = stars
  if (stars !== null) i.services['rating:island'] = { now: () => ({ stars: now }) }
  i.start()
  const tourists = () => i.services['villagers:tourists'] as Tourists
  const residents = () => i.bond().ids()
  const bodies = () => [...i.entities].filter((e) => e.tourist).map((e) => e.tourist!.id)
  const storied = new Set(i.arcs.map((a) => a.villager))
  let day = i.time.dayIndex
  const morning = () => i.day(++day)
  return { i, tourists, residents, bodies, storied, morning, rate: (n: number) => void (now = n) }
}

describe('tourists', () => {
  it('nobody comes to an island without a star, and those without a story don’t move in by themselves', () => {
    const { tourists, residents, storied, morning, bodies } = visited(0)
    const before = residents().filter((id) => !storied.has(id))
    for (let d = 0; d < 12; d++) morning()
    expect(tourists().here()).toBeNull()
    expect(bodies()).toEqual([])
    // (one who was here may have left: nobody new came)
    expect(residents().filter((id) => !storied.has(id) && !before.includes(id))).toEqual([])
  })

  it('without a rating at all, neighbours move in as they did', () => {
    const { residents, storied, morning, bodies } = visited(null)
    const before = residents().filter((id) => !storied.has(id)).length
    for (let d = 0; d < 12; d++) morning()
    expect(bodies()).toEqual([])
    expect(residents().filter((id) => !storied.has(id)).length).toBeGreaterThan(before)
  })

  it('a star brings one who doesn’t live here and has no story, for a day', () => {
    const { tourists, residents, storied, morning, bodies } = visited(3)
    morning()
    const who = tourists().here()!
    expect(who).toBeTruthy()
    expect(bodies()).toEqual([who])
    expect(residents()).not.toContain(who)
    expect(storied.has(who)).toBe(false)
    expect(tourists().queue()).not.toContain(who)
    morning()
    expect(tourists().here()).toBeNull()
    expect(bodies()).toEqual([])
  })

  it('carries what they carry at home', () => {
    const { i, tourists, morning } = visited(3)
    for (const o of file('villagers/villagers.outfits')) i.registry('villagers:outfits').register(o as never, 'test')
    const get = <T>(of: string, id: string) => i.registry(`villagers:${of}`).get(id) as T | undefined
    const seen = new Set<string>()
    for (let d = 0; d < 60; d++) {
      morning()
      const id = tourists().here()
      if (!id) continue
      const v = get<{ prop?: string; outfit?: string }>('villagers', id)!
      const prop = v.prop ?? get<{ prop?: string }>('outfits', v.outfit ?? '')?.prop
      const body = [...i.entities].find((e) => e.tourist)!
      expect(body.inventory?.slots[body.inventory.equipped ?? 0]?.id, id).toBe(prop)
      if (prop) seen.add(prop)
    }
    expect(seen.size).toBeGreaterThan(0)
  })

  it('asked to stay, the tourist moves in and is a tourist no more', () => {
    const { tourists, residents, morning, bodies } = visited(3)
    morning()
    const who = tourists().here()!
    expect(tourists().invite()).toBeNull()
    expect(residents()).toContain(who)
    expect(tourists().here()).toBeNull()
    expect(bodies()).toEqual([])
    expect(tourists().invite()).toBe('nobody')
  })

  it('will not stay on an island that lost its stars, nor on a full one', () => {
    const { tourists, residents, morning, rate } = visited(3)
    morning()
    const who = tourists().here()!
    rate(0)
    expect(tourists().invite()).toBe('rating')
    rate(3)
    // fill the island with the tourists that follow
    for (let d = 0; d < 60 && residents().length < 10; d++) {
      if (tourists().here() && tourists().here() !== who) tourists().invite()
      morning()
      if (!tourists().here()) morning()
    }
    expect(residents().length).toBeGreaterThanOrEqual(10)
    while (!tourists().here()) morning()
    expect(tourists().invite()).toBe('full')
  })

  it('the tourist and the queue are kept with the island', () => {
    const { i, tourists, morning, bodies } = visited(3)
    morning()
    const who = tourists().here()
    const queue = [...tourists().queue()]
    i.reload()
    expect(tourists().here()).toBe(who)
    expect(tourists().queue()).toEqual(queue)
    expect(bodies()).toEqual([who])
  })

  it('no more than ten live on the island, those with a story included', () => {
    for (const stars of [null, 5]) {
      const { tourists, residents, morning } = visited(stars)
      for (let d = 0; d < 80; d++) {
        if (stars !== null && tourists().here()) tourists().invite()
        morning()
        expect(residents().length).toBeLessThanOrEqual(10)
      }
      expect(residents().length).toBeGreaterThan(6)
    }
  })

  it('a full island takes nobody in however they are asked: a story’s next teller waits for a place', () => {
    const { i, residents, morning } = visited(null)
    for (let d = 0; d < 60 && residents().length < 10; d++) morning()
    expect(residents().length).toBe(10)
    const waiting = i.arcs.map((a) => a.villager).find((id) => !residents().includes(id))!
    expect((i.services['villagers:bond'] as { invite(id: string): boolean }).invite(waiting)).toBe(false)
    expect(residents().length).toBe(10)
  })

  it('newcomers come every other morning, not every morning', () => {
    const { residents, morning } = visited(null)
    let before = residents().length
    let last = -9
    for (let d = 0; d < 12; d++) {
      morning()
      if (residents().length > before) {
        expect(d - last, `day ${d}`).toBeGreaterThanOrEqual(2)
        last = d
      }
      before = residents().length
    }
    expect(last).toBeGreaterThan(0)
  })
})
