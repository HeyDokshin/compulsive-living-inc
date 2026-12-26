/** When a calendar event is on: between two dates (over the new year too), or on its weekdays. */
import { describe, expect, it } from 'vitest'
import { isOn, nextRun } from '../../../src/plugins/events/calendar'

describe('calendar events', () => {
  it('checks date ranges, also over the new year, and weekdays', () => {
    expect(isOn({ from: [11, 15], to: [11, 30] }, { month: 11, day: 20, weekday: 5 })).toBe(true)
    expect(isOn({ from: [11, 15], to: [11, 30] }, { month: 12, day: 1, weekday: 2 })).toBe(false)
    expect(isOn({ from: [12, 15], to: [1, 7] }, { month: 1, day: 3, weekday: 1 })).toBe(true)
    expect(isOn({ from: [12, 15], to: [1, 7] }, { month: 1, day: 8, weekday: 2 })).toBe(false)
    expect(isOn({ weekdays: [6] }, { month: 3, day: 7, weekday: 6 })).toBe(true)
    expect(isOn({ weekdays: [6] }, { month: 3, day: 8, weekday: 0 })).toBe(false)
    expect(isOn({}, { month: 3, day: 8, weekday: 0 })).toBe(false)
  })
})

describe('the days of an event in a row', () => {
  const day = (y: number, m: number, d: number) => Math.round(Date.UTC(y, m - 1, d) / 86_400_000)
  const lights = { from: [12, 15], to: [1, 7] } as const
  const whole = { from: day(2026, 12, 15), to: day(2027, 1, 7) }

  it('are those going on, from their first day, or the next ones', () => {
    expect(nextRun({ from: [...lights.from], to: [...lights.to] }, day(2027, 1, 3), 'north')).toEqual(whole)
    expect(nextRun({ from: [...lights.from], to: [...lights.to] }, day(2026, 6, 1), 'north')).toEqual(whole)
  })
  it('are one for a day of the week, and none for what never is', () => {
    expect(nextRun({ weekdays: [6] }, day(2027, 1, 4), 'north')).toEqual({ from: day(2027, 1, 9), to: day(2027, 1, 9) })
    expect(nextRun({ weekdays: [9] }, day(2027, 1, 4), 'north')).toBeNull()
  })
})
