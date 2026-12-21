/** Who moves in next: neighbours with a story take turns with the others while there is room (HEY-165). */
import { describe, expect, it } from 'vitest'
import { nextArrival, type ArrivalCount } from '../../../src/plugins/villagers/arrivals'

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
    for (;;) {
      c.room = c.firstHere + c.othersHere < max
      const turn = nextArrival(c)
      if (!turn) break
      came.push(turn)
      if (turn === 'first') (c.firstHere++, c.firstWaiting--)
      else (c.othersHere++, c.othersWaiting--)
    }
    // turn about until the island is full, then only those with a story, over the limit
    expect(came).toEqual(['other', 'first', 'other', 'first', 'other', 'first', 'first', 'first', 'first'])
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
