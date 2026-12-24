/** Calls of the island's creatures: each has its season, its hours and its weather. */
import { describe, expect, it } from 'vitest'
import { callRate } from '../../../src/plugins/ambience/calls'

describe('the voices of the seasons', () => {
  it('are heard in their season and at their hours, in dry weather', () => {
    const cricket = { hours: [19.5, 5.5] as [number, number], seasons: { summer: 1 }, dry: true }
    expect(callRate(cricket, 'summer', 23, true)).toBe(1)
    expect(callRate(cricket, 'summer', 3, true)).toBe(1)
    expect([callRate(cricket, 'winter', 23, true), callRate(cricket, 'summer', 12, true), callRate(cricket, 'summer', 23, false)]).toEqual([0, 0, 0])
  })
})
