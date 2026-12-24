/** Who moves in next: neighbours with a story take turns with the others while there is room (HEY-165). */
import { describe, expect, it } from 'vitest'
import { firstNeighbours, homeSeed, nextArrival, type ArrivalCount } from '../../../src/plugins/villagers/arrivals'

const count = (c: Partial<ArrivalCount>): ArrivalCount => ({
  firstHere: 0,
  othersHere: 0,
  firstWaiting: 0,
  othersWaiting: 0,
  room: true,
  firstOverLimit: true,
  ...c,
})

describe('who moves in next', () => {
  it('a new island of eight: the others are met as often as those with a story', () => {
    // as the game starts it: two with a story and a guest, eight with a story in all, fifteen without
    const c = count({ firstHere: 2, othersHere: 1, firstWaiting: 6, othersWaiting: 14 })
    const came: string[] = []
    const max = 8
    // (no more turns than there are neighbours waiting)
    for (let left = c.firstWaiting + c.othersWaiting; left > 0; left--) {
      c.room = c.firstHere + c.othersHere < max
      const turn = nextArrival(c)
      if (!turn) break
      came.push(turn)
      if (turn === 'first') (c.firstHere++, c.firstWaiting--)
      else (c.othersHere++, c.othersWaiting--)
    }
    // turn about until the island is full, then only those with a story, over the limit
    expect(came).toEqual(['other', 'first', 'other', 'first', 'other', 'first', 'first', 'first', 'first'])
    c.room = c.firstHere + c.othersHere < max
    expect(nextArrival(c)).toBeNull()
    expect(c.firstWaiting).toBe(0)
    expect(c.othersHere).toBe(4)
  })

  it('a full island takes only those who come first, and only if they may go over the limit', () => {
    expect(nextArrival(count({ room: false, firstWaiting: 1, othersWaiting: 3 }))).toBe('first')
    expect(nextArrival(count({ room: false, firstWaiting: 1, othersWaiting: 3, firstOverLimit: false }))).toBeNull()
    expect(nextArrival(count({ room: false, othersWaiting: 3 }))).toBeNull()
  })

  it('whoever is left comes when the other kind has run out', () => {
    expect(nextArrival(count({ firstHere: 8, othersHere: 1, othersWaiting: 2 }))).toBe('other')
    expect(nextArrival(count({ firstHere: 1, othersHere: 0, firstWaiting: 2 }))).toBe('first')
    expect(nextArrival(count({}))).toBeNull()
  })
})

describe("a new island's first neighbours", () => {
  const all = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({ id: `villagers:${id}`, ...(id === 'e' ? { skin: 'villagers:e_skin' } : {}) }))
  const ids = (list: Array<{ id: string }>) => list.map((v) => v.id)

  it('are the same for the same island, whatever order the content came in', () => {
    expect(ids(firstNeighbours(all, 42, [], 6, false))).toEqual(ids(firstNeighbours([...all].reverse(), 42, [], 6, false)))
    expect(ids(firstNeighbours(all, 42, [], 6, false)).sort()).toEqual(ids(all))
    const orders = new Set([1, 2, 3, 4, 5, 6, 7, 8].map((seed) => ids(firstNeighbours(all, seed, [], 6, false)).join()))
    expect(orders.size).toBeGreaterThan(1)
    expect(all.map((v) => v.id)).toEqual(['a', 'b', 'c', 'd', 'e', 'f'].map((id) => `villagers:${id}`))
  })

  it('the skinned come before the rest, and among each those named first', () => {
    const order = ids(firstNeighbours(all, 7, ['villagers:c'], 3, false))
    expect(order).toHaveLength(3)
    expect(order[0]).toBe('villagers:e')
    expect(order[1]).toBe('villagers:c')
  })

  it('one place stays for a neighbour without a story when the rest all have one', () => {
    const first = ['villagers:a', 'villagers:b', 'villagers:c', 'villagers:e']
    expect(firstNeighbours(all, 7, first, 3, false).every((v) => first.includes(v.id))).toBe(true)
    const kept = ids(firstNeighbours(all, 7, first, 3, true))
    expect(kept.slice(0, 2).every((id) => first.includes(id))).toBe(true)
    expect(first).not.toContain(kept[2])
    // a single place, or nobody without a story: as it was
    expect(first).toContain(ids(firstNeighbours(all, 7, first, 1, true))[0])
    expect(ids(firstNeighbours(all.slice(0, 3), 7, first, 3, true)).sort()).toEqual(ids(all.slice(0, 3)))
  })

  it('the search for a plot starts at a place of their own', () => {
    expect(homeSeed(42, 'villagers:a')).toBe(homeSeed(42, 'villagers:a'))
    expect(homeSeed(42, 'villagers:a')).not.toBe(homeSeed(42, 'villagers:b'))
    expect(homeSeed(42, 'villagers:a')).not.toBe(homeSeed(43, 'villagers:a'))
    expect(homeSeed(-5, 'villagers:a')).toBeGreaterThanOrEqual(0)
  })
})
