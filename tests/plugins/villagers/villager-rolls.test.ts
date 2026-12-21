/** The day's lucky rolls of a talk with a neighbour (stage 37): a thing and, apart from it, a recipe — the same for a date however often it is asked. */
import { describe, expect, it } from 'vitest'
import { giftOf, rollsFor } from '../../../src/plugins/villagers/rolls'

const CHANCE = { item: 0.1, recipe: 0.1 }

describe('lucky rolls of a conversation', () => {
  it('rolls a date once: the same answer however often, and whenever, it is asked', () => {
    for (let day = 0; day < 50; day++) {
      const first = rollsFor(7, day, 'villagers:a', CHANCE)
      expect(rollsFor(7, day, 'villagers:a', CHANCE)).toEqual(first)
      // other dates were looked at in between (the clock was moved there and back)
      rollsFor(7, day + 3, 'villagers:a', CHANCE)
      rollsFor(7, day - 2, 'villagers:a', CHANCE)
      expect(rollsFor(7, day, 'villagers:a', CHANCE)).toEqual(first)
    }
  })
  it('comes up about one day in ten for a thing, and for a recipe on its own', () => {
    let item = 0
    let recipe = 0
    let both = 0
    const days = 20000
    for (let day = 0; day < days; day++) {
      const r = rollsFor(12345, day, 'villagers:kryak', CHANCE)
      if (r.item) item++
      if (r.recipe) recipe++
      if (r.item && r.recipe) both++
    }
    expect(item / days).toBeGreaterThan(0.08)
    expect(item / days).toBeLessThan(0.12)
    expect(recipe / days).toBeGreaterThan(0.08)
    expect(recipe / days).toBeLessThan(0.12)
    // two rolls, not one: both come up together about one day in a hundred
    expect(both / days).toBeGreaterThan(0.004)
    expect(both / days).toBeLessThan(0.02)
  })
  it('is each neighbour’s own, and each island’s', () => {
    const days = Array.from({ length: 400 }, (_, d) => d)
    const hits = (seed: number, who: string) => days.filter((d) => rollsFor(seed, d, who, CHANCE).item).join()
    expect(hits(1, 'villagers:a')).not.toBe(hits(1, 'villagers:b'))
    expect(hits(1, 'villagers:a')).not.toBe(hits(2, 'villagers:a'))
  })
  it('never comes up with no chance and always does with a sure one', () => {
    for (let day = 0; day < 200; day++) {
      expect(rollsFor(3, day, 'x', { item: 0, recipe: 0 })).toEqual({ item: false, recipe: false })
      expect(rollsFor(3, day, 'x', { item: 1, recipe: 1 })).toEqual({ item: true, recipe: true })
    }
  })
  it('picks the same present of a pool for a date, and something of it always', () => {
    const pool = ['a', 'b', 'c', 'd', 'e']
    const seen = new Set<string>()
    for (let day = 0; day < 200; day++) {
      const g = giftOf(pool, 9, day, 'villagers:a')
      expect(pool).toContain(g)
      expect(giftOf(pool, 9, day, 'villagers:a')).toBe(g)
      seen.add(g!)
    }
    expect(seen.size).toBe(pool.length)
    expect(giftOf([], 9, 1, 'villagers:a')).toBeUndefined()
  })
})
