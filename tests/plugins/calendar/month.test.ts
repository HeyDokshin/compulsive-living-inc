import { describe, expect, it } from 'vitest'
import { fitted, pageOf, placed, turned, type Span } from '../../../src/plugins/calendar/month'
import { dayOf, indexOfDay } from '../../../src/shared/days'

const at = (y: number, m: number, d: number) => indexOfDay(y, m, d)
const thing = (from: number, to = from): Span => ({ from, to })

describe('days by their number', () => {
  it('there and back', () => {
    expect(dayOf(at(2027, 1, 8))).toEqual({ year: 2027, month: 1, day: 8, weekday: 5 })
    expect(at(2026, 13, 1)).toBe(at(2027, 1, 1))
  })
})

describe('a page of the calendar', () => {
  it('begins with a Monday and holds the whole month', () => {
    for (let m = 1; m <= 24; m++) {
      const { first, weeks } = pageOf({ year: 2027, month: m })
      expect(dayOf(first).weekday).toBe(1)
      expect(first).toBeLessThanOrEqual(at(2027, m, 1))
      expect(first).toBeGreaterThan(at(2027, m, 1) - 7)
      expect(first + weeks * 7).toBeGreaterThanOrEqual(at(2027, m + 1, 1))
    }
  })
  it('is four weeks for a February that begins on a Monday', () => expect(pageOf({ year: 2027, month: 2 }).weeks).toBe(4))
  it('turns to the same day of another month, or its last', () => {
    expect(turned(at(2027, 1, 31), 1)).toBe(at(2027, 2, 28))
    expect(turned(at(2027, 1, 15), -1)).toBe(at(2026, 12, 15))
    expect(turned(at(2028, 2, 29), 12)).toBe(at(2029, 2, 28))
  })
})

describe('a week of things', () => {
  const monday = at(2027, 5, 3)
  it('gives each a line of its own, long ones first', () => {
    const [long, one, other] = placed([thing(monday + 1), thing(monday + 1), thing(monday - 3, monday + 2)], monday)
    expect(long).toMatchObject({ line: 0, at: 0, days: 3, before: true, after: false })
    expect([one!.line, other!.line]).toEqual([1, 2])
  })
  it('puts what does not meet on one line, and cuts what goes on at the week’s end', () => {
    const week = placed([thing(monday), thing(monday + 4, monday + 9), thing(monday + 20)], monday)
    expect(week.map((p) => [p.at, p.days, p.line, p.after])).toEqual([
      [4, 3, 0, true],
      [0, 1, 0, false],
    ])
  })
  it('says how many had no room, and counts the one that gave its line to say so', () => {
    const week = placed([thing(monday), thing(monday), thing(monday), thing(monday + 1), thing(monday + 1)], monday)
    const { shown, more } = fitted(week, 2)
    expect(more).toEqual([2, 0, 0, 0, 0, 0, 0])
    expect(shown.filter((p) => p.at === 0)).toHaveLength(1)
    expect(shown.filter((p) => p.at === 1)).toHaveLength(2)
  })
  it('shows all there is when it fits', () => expect(fitted(placed([thing(monday), thing(monday)], monday), 2).more.every((n) => n === 0)).toBe(true))
})
