/** When a calendar event is on: between two dates (over the new year too), or on its weekdays. */
import { describe, expect, it } from 'vitest'
import { isOn } from '../../../src/plugins/events/calendar'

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
