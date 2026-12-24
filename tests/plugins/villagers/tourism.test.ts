import { describe, expect, it } from 'vitest'
import { fillQueue, mayInvite, noTourists, touristEvery, tourMorning } from '../../../src/plugins/villagers/tourism'

const TIERS = [
  { stars: 1, every: 4 },
  { stars: 3, every: 3 },
  { stars: 5, every: 2 },
  { stars: 8, every: 1 },
]
const first = () => 0
const waiting = ['a', 'b', 'c', 'd', 'e']

describe('how often tourists come', () => {
  it('nobody comes to an island without a star', () => {
    expect(touristEvery(0, TIERS)).toBeNull()
  })
  it('the more stars, the more often: the highest step reached counts', () => {
    expect(touristEvery(1, TIERS)).toBe(4)
    expect(touristEvery(4, TIERS)).toBe(3)
    expect(touristEvery(7, TIERS)).toBe(2)
    expect(touristEvery(10, TIERS)).toBe(1)
  })
  it('the steps may be given in any order', () => {
    expect(touristEvery(6, [...TIERS].reverse())).toBe(2)
  })
})

describe('the queue of tourists', () => {
  it('is filled to its size with those still waiting, nobody twice', () => {
    const q = fillQueue([], waiting, 3, first)
    expect(q).toHaveLength(3)
    expect(new Set(q).size).toBe(3)
    expect(q.every((id) => waiting.includes(id))).toBe(true)
  })
  it('keeps its order, and drops those who live here by now', () => {
    expect(fillQueue(['c', 'x', 'a'], waiting, 2, first)).toEqual(['c', 'a'])
    expect(fillQueue(['c', 'a'], waiting, 3, first).slice(0, 2)).toEqual(['c', 'a'])
  })
  it('is as long as there are people to come', () => {
    expect(fillQueue([], ['a'], 3, first)).toEqual(['a'])
  })
})

describe('a morning', () => {
  const opts = { every: 3 as number | null, stay: 1, waiting, size: 3, random: first }

  it('the first tourist comes as soon as the rating lets them, the next one after the pause', () => {
    const one = tourMorning(noTourists(), 10, opts)
    expect(one.came).toBe(one.state.here!.id)
    expect(one.state.here!.until).toBe(11)
    expect(one.state.next).toBe(13)
    const two = tourMorning(one.state, 11, opts)
    expect(two.left).toBe(one.came)
    expect(two.came).toBeNull()
    expect(two.state.here).toBeNull()
    expect(tourMorning(two.state, 12, opts).came).toBeNull()
    expect(tourMorning(two.state, 13, opts).came).not.toBeNull()
  })
  it('the one who comes is the head of the queue, and is not in it any more', () => {
    const before = fillQueue([], waiting, 3, first)
    const { state, came } = tourMorning({ ...noTourists(), queue: before }, 10, opts)
    expect(came).toBe(before[0])
    expect(state.queue).not.toContain(came)
    expect(state.queue).toHaveLength(3)
  })
  it('nobody comes while the island has no star, and one who is here still leaves', () => {
    const here = { ...noTourists(), here: { id: 'a', until: 11 }, next: 13 }
    const m = tourMorning(here, 20, { ...opts, every: null })
    expect(m.left).toBe('a')
    expect(m.came).toBeNull()
  })
  it('a tourist who stays longer keeps the place', () => {
    const one = tourMorning(noTourists(), 10, { ...opts, stay: 3, every: 1 })
    const two = tourMorning(one.state, 11, { ...opts, stay: 3, every: 1 })
    expect(two.left).toBeNull()
    expect(two.came).toBeNull()
    expect(two.state.here).toEqual(one.state.here)
  })
  it('one who moved in meanwhile is not a tourist any more', () => {
    const here = { ...noTourists(), here: { id: 'z', until: 30 }, next: 40 }
    expect(tourMorning(here, 12, opts).state.here).toBeNull()
  })
})

describe('asking a tourist to stay', () => {
  it('takes room on the island and enough stars', () => {
    expect(mayInvite(9, 10, 2, 1)).toBeNull()
    expect(mayInvite(10, 10, 9, 1)).toBe('full')
    expect(mayInvite(3, 10, 0, 1)).toBe('rating')
  })
})
