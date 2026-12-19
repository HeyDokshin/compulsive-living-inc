import { describe, expect, it } from 'vitest'
import { isOn, phaseOf, shifted, yearOf, type When } from '../src/plugins/events/calendar'

const lights: When = { from: [12, 15], to: [1, 7], season: 'winter', prep: 7 }
const day = (month: number, d: number, year = 2026) => ({ month, day: d, weekday: 0, year })

describe('seasonal festivals', () => {
  it('the south has it half a year later', () => {
    expect(shifted(lights, 'south')).toMatchObject({ from: [6, 15], to: [7, 7] })
    expect(shifted(lights, 'north')).toBe(lights)
    expect(shifted({ from: [5, 10], to: [5, 16] }, 'south')).toMatchObject({ from: [5, 10], to: [5, 16] })
    expect(shifted({ from: [8, 31], to: [9, 5], season: 'summer' }, 'south').from).toEqual([2, 28])
  })

  it('is on by the hemisphere, and as before without one', () => {
    expect(isOn(lights, day(12, 20))).toBe(true)
    expect(isOn(lights, day(12, 20), 'south')).toBe(false)
    expect(isOn(lights, day(6, 20), 'south')).toBe(true)
    expect(isOn({ weekdays: [0], season: 'winter' }, day(6, 20), 'south')).toBe(true)
  })

  it('preparation, the days themselves, and nothing after', () => {
    expect(phaseOf(lights, day(12, 7), 7, 'north')).toBe(null)
    expect(phaseOf(lights, day(12, 8), 7, 'north')).toBe('prep')
    expect(phaseOf(lights, day(12, 31), 7, 'north')).toBe('on')
    expect(phaseOf(lights, day(1, 1, 2027), 7, 'north')).toBe('on')
    expect(phaseOf(lights, day(1, 8, 2027), 7, 'north')).toBe(null)
    expect(phaseOf(lights, day(6, 8), 7, 'south')).toBe('prep')
    expect(phaseOf(lights, day(7, 7), 7, 'south')).toBe('on')
    expect(phaseOf(lights, day(7, 8), 7, 'south')).toBe(null)
    expect(phaseOf(lights, day(12, 20), 7, 'south')).toBe(null)
  })

  it('preparation reaches back over the new year, and weekday markets have none', () => {
    const early: When = { from: [1, 3], to: [1, 9] }
    expect(phaseOf(early, day(12, 28), 7, 'north')).toBe('prep')
    expect(phaseOf(early, day(12, 26), 7, 'north')).toBe(null)
    expect(phaseOf({ weekdays: [6] }, day(3, 6), 7, 'north')).toBe(null)
    expect(phaseOf(lights, day(12, 14), 0, 'north')).toBe(null)
  })

  it("a window over the new year is one year's festival", () => {
    expect(yearOf(lights, day(12, 31, 2026), 'north')).toBe(2026)
    expect(yearOf(lights, day(1, 5, 2027), 'north')).toBe(2026)
    expect(yearOf(lights, day(12, 9, 2027), 'north')).toBe(2027) // preparation counts
    expect(yearOf(lights, day(3, 1, 2027), 'north')).toBe(2026) // the latest one
    expect(yearOf(lights, day(6, 8, 2027), 'south')).toBe(2027)
    expect(yearOf(lights, day(6, 7, 2027), 'south')).toBe(2026)
    // a festival early in January belongs to the year it is held in, its preparation too
    expect(yearOf({ from: [1, 3], to: [1, 9], prep: 7 }, day(12, 28, 2026), 'north')).toBe(2027)
  })
})
