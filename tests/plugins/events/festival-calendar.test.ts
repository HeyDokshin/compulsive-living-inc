import { readFileSync } from 'node:fs'
import JSON5 from 'json5'
import { describe, expect, it } from 'vitest'
import { isOn, phaseOf, shifted, yearOf, type When } from '../../../src/plugins/events/calendar'

const lights: When = { from: [12, 15], to: [1, 7], season: 'winter', prep: 7 }
const day = (month: number, d: number, year = 2026) => ({ month, day: d, weekday: 0, year })

describe('seasonal festivals', () => {
  it('the south has it half a year later', () => {
    expect(shifted(lights, 'south')).toMatchObject({ from: [6, 15], to: [7, 7] })
    expect(shifted(lights, 'north')).toBe(lights)
    expect(shifted({ from: [5, 1], to: [5, 7] }, 'south')).toMatchObject({ from: [5, 1], to: [5, 7] })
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

/** The calendar as shipped, day by day through a year, the way the plugin reads it: the first event that is on, else the first being prepared. */
describe('the calendar of the year, in both hemispheres', () => {
  type Ev = When & { id: string }
  const events = (JSON5.parse(readFileSync('content/events/events.calendar.json5', 'utf8')) as { entries: Ev[] }).entries
  const stories = events.filter((e) => e.season)
  const LENGTHS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
  // 2026 began on a Thursday
  const year = LENGTHS.flatMap((n, m) => Array.from({ length: n }, (_, d) => ({ month: m + 1, day: d + 1 }))).map((d, i) => ({
    ...d,
    weekday: (4 + i) % 7,
    year: 2026,
  }))
  const plaza = (today: (typeof year)[number], hemisphere: 'north' | 'south') => {
    for (const want of ['on', 'prep'] as const) {
      const ev = events.find((e) => phaseOf(e, today, e.prep ?? 0, hemisphere) === want)
      if (ev) return { id: ev.id, phase: want }
    }
    return null
  }

  it('has four seasonal festivals with a week of preparation each', () => {
    expect(stories.map((e) => e.season).sort()).toEqual(['autumn', 'spring', 'summer', 'winter'])
    expect(stories.every((e) => e.prep === 7)).toBe(true)
  })

  it.each(['north', 'south'] as const)('%s: every festival has its week of preparation and all its days on the plaza', (hemisphere) => {
    for (const fest of stories) {
      const prep = year.filter((d) => phaseOf(fest, d, 7, hemisphere) === 'prep')
      const on = year.filter((d) => phaseOf(fest, d, 7, hemisphere) === 'on')
      expect(prep, fest.id).toHaveLength(7)
      expect(on.length, fest.id).toBeGreaterThanOrEqual(14)
      // on its days the plaza is its own, whatever else the calendar has
      for (const d of on) expect(plaza(d, hemisphere), `${fest.id} ${d.month}/${d.day}`).toEqual({ id: fest.id, phase: 'on' })
      // while it is prepared only the weekly market may take the plaza for a day
      const taken = prep.filter((d) => plaza(d, hemisphere)?.id !== fest.id)
      expect(
        taken.every((d) => events.find((e) => e.id === plaza(d, hemisphere)!.id)!.weekdays),
        fest.id,
      ).toBe(true)
      expect(taken.length, fest.id).toBeLessThanOrEqual(1)
      // one year's festival all the way through, from the first day of preparation, the days after the new year included
      const start = year.findIndex((d, i) => phaseOf(fest, d, 7, hemisphere) === 'prep' && phaseOf(fest, year[(i + 364) % 365]!, 7, hemisphere) === null)
      for (let i = 0; i < prep.length + on.length; i++) {
        const d = year[(start + i) % 365]!
        expect(yearOf(fest, { ...d, year: start + i >= 365 ? 2027 : 2026 }, hemisphere), `${fest.id} ${d.month}/${d.day}`).toBe(2026)
      }
    }
  })

  it.each(['north', 'south'] as const)('%s: no two festivals are prepared or held on the same day, and each comes in its own season', (hemisphere) => {
    for (const d of year) {
      const busy = stories.filter((e) => phaseOf(e, d, 7, hemisphere))
      expect(busy.length, `${d.month}/${d.day}`).toBeLessThanOrEqual(1)
    }
    const SEASON = ['winter', 'winter', 'spring', 'spring', 'spring', 'summer', 'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter']
    const flip: Record<string, string> = { winter: 'summer', summer: 'winter', spring: 'autumn', autumn: 'spring' }
    for (const fest of stories) {
      const first = year.find((d) => isOn(fest, d, hemisphere) && !isOn(fest, year[(year.indexOf(d) + 364) % 365]!, hemisphere))!
      const season = SEASON[first.month - 1]!
      expect(hemisphere === 'south' ? flip[season] : season, fest.id).toBe(fest.season)
    }
  })

  it.each(['north', 'south'] as const)('%s: every other dated event keeps all its days, and the market most of its Saturdays', (hemisphere) => {
    for (const ev of events.filter((e) => !e.season)) {
      const own = year.filter((d) => isOn(ev, d, hemisphere))
      const held = own.filter((d) => plaza(d, hemisphere)?.id === ev.id)
      if (ev.weekdays) expect(held.length, ev.id).toBeGreaterThanOrEqual(30)
      else expect(held, ev.id).toEqual(own)
    }
  })
})
