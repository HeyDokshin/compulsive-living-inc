import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { seasonOf, seasonOfDay, toGameDate, localDayIndex, zodiacOf, moonPhase, moonAge, formatLongDate } from '../../../src/engine/time/calendar'
import { TimeService, migrateSavedTime } from '../../../src/engine/time/TimeService'
import { EventBus } from '../../../src/engine/events/EventBus'
import { EngineConfigSchema } from '../../../src/engine/engineConfig'
import type { GameEvents } from '../../../src/engine/types'

describe('calendar', () => {
  it('names the zodiac sign at its borders', () => {
    expect(zodiacOf(0, 5)).toBe('Козерог')
    expect(zodiacOf(0, 20)).toBe('Водолей')
    expect(zodiacOf(3, 25)).toBe('Телец')
    expect(zodiacOf(10, 26)).toBe('Стрелец')
    expect(zodiacOf(11, 21)).toBe('Стрелец')
    expect(zodiacOf(11, 22)).toBe('Козерог')
  })

  it('knows the phase of the moon', () => {
    // known full moons and new moons (UTC)
    expect(moonPhase(Date.UTC(2024, 0, 25, 18))).toBe(4)
    expect(moonPhase(Date.UTC(2025, 9, 7, 3))).toBe(4)
    expect(moonPhase(Date.UTC(2024, 3, 8, 18))).toBe(0)
    expect(moonAge(Date.UTC(2000, 0, 6, 18, 14))).toBeCloseTo(0, 5)
    // a quarter a week after the new moon
    expect(moonPhase(Date.UTC(2024, 3, 15, 18))).toBe(2)
  })

  it('writes the day in full', () => {
    const g = toGameDate(new Date(2026, 10, 27, 10).getTime())
    expect(formatLongDate(g)).toEqual(['Пятница,', '27 ноября'])
  })

  it('maps months to seasons for both hemispheres', () => {
    expect(seasonOf(10, 'north')).toBe('autumn')
    expect(seasonOf(10, 'south')).toBe('spring')
    expect(seasonOf(0, 'north')).toBe('winter')
    expect(seasonOf(6, 'south')).toBe('winter')
  })

  it('knows the season of any day by its index', () => {
    const day = (month: number, date: number) => localDayIndex(new Date(2026, month, date, 15))
    expect([day(1, 28), day(2, 1), day(4, 31), day(5, 1)].map((d) => seasonOfDay(d, 'north'))).toEqual(['winter', 'spring', 'spring', 'summer'])
    expect(seasonOfDay(day(5, 1), 'south')).toBe('winter')
  })

  it('local day index changes at local midnight', () => {
    const a = new Date(2026, 10, 20, 23, 59)
    const b = new Date(2026, 10, 21, 0, 1)
    expect(localDayIndex(b) - localDayIndex(a)).toBe(1)
    const g = toGameDate(new Date(2026, 10, 20, 14, 30).getTime())
    expect(g.hour).toBeCloseTo(14.5)
    expect(g.season).toBe('autumn')
  })
})

function clock(mode: 'real' | 'scaled' | 'frozen', maxCatchUpDays = 30) {
  const cfg = EngineConfigSchema.parse({ time: { mode, scale: 3600, maxCatchUpDays } }).time
  const events = new EventBus<GameEvents>()
  const days: Array<{ dayIndex: number; catchUp: boolean; back: boolean }> = []
  const hours: number[] = []
  events.on('time:day', (d) => days.push({ dayIndex: d.dayIndex, catchUp: d.catchUp, back: d.back }))
  events.on('time:hour', (h) => hours.push(h.hour))
  return { t: new TimeService(cfg, events), days, hours, cfg }
}

describe('TimeService', () => {
  // the service reads the device's clock: it stands at half past nine of a June morning, so that no test
  // depends on the hour it runs at (nor crosses a midnight or a change of the clocks by itself)
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 5, 10, 9, 30))
  })
  afterEach(() => void vi.useRealTimers())

  it('does not go past the last date there is', () => {
    const { t } = clock('real')
    const before = t.now().dayIndex
    expect(() => t.shift(1e17)).toThrow('такой даты не бывает')
    expect(t.now().dayIndex).toBe(before)
  })

  it('scaled clock advances while playing and fires hour/day events', () => {
    const { t, days, hours } = clock('scaled')
    t.reset()
    const start = t.now()
    for (let i = 0; i < 30; i++) t.tick(1, false) // 30 real s × 3600 = 30 game hours
    expect(t.now().ms - start.ms).toBeCloseTo(30 * 3_600_000, -3)
    // from 9:30 to 15:30 of the next day: one midnight, thirty new hours
    expect(days).toHaveLength(1)
    expect(hours).toHaveLength(30)
    const before = t.now().ms
    t.tick(10, true) // paused: no time passes
    expect(t.now().ms).toBe(before)
  })

  it('replays days missed while away (capped) after loading', () => {
    const { t, days } = clock('real', 5)
    t.reset()
    const saved = t.save()
    saved.lastDayIndex -= 9 // pretend the save is 9 days old
    t.load(saved)
    expect(days).toHaveLength(0) // nothing until the session has started
    t.flushCatchUp()
    expect(days).toHaveLength(5) // capped
    expect(days.slice(0, 4).every((d) => d.catchUp)).toBe(true)
    expect(days[4]!.catchUp).toBe(false)
    expect(days[4]!.dayIndex).toBe(t.now().dayIndex)
  })

  it('time travel forward lives through the days, quietly but for the last', () => {
    const { t, days } = clock('real')
    t.reset()
    t.shift(3 * 86_400_000)
    expect(days.map((d) => d.dayIndex)).toEqual([1, 2, 3].map((n) => t.now().dayIndex - 3 + n))
    expect(days.map((d) => d.catchUp)).toEqual([true, true, false])
    expect(days.every((d) => !d.back)).toBe(true)
    t.setHour(18.5)
    expect(t.now().hour).toBeCloseTo(18.5, 1)
  })

  it('going back starts the chosen day again', () => {
    const { t, days } = clock('real')
    t.reset()
    const start = t.now().dayIndex
    t.shift(3 * 86_400_000)
    days.length = 0
    t.shift(-2 * 86_400_000)
    t.tick(0.016, false)
    expect(days).toEqual([{ dayIndex: start + 1, catchUp: false, back: true }])
    // and forward again to a date already lived: an ordinary new day
    t.shift(86_400_000)
    expect(days.at(-1)).toEqual({ dayIndex: start + 2, catchUp: false, back: false })
  })

  it('a long jump forward lives through only the last maxCatchUpDays, in one go', () => {
    const { t, days } = clock('real', 5)
    t.reset()
    t.shift(400 * 86_400_000)
    expect(days).toHaveLength(5)
    expect(days.at(-1)).toMatchObject({ dayIndex: t.now().dayIndex, catchUp: false })
    t.tick(0.016, false)
    expect(days).toHaveLength(5) // nothing left over for the next frames
  })

  it('setDate moves to a calendar date and keeps the hour', () => {
    const { t, days } = clock('real')
    t.reset()
    t.setHour(10)
    const before = t.now()
    const d = new Date(before.ms)
    t.setDate(d.getFullYear(), d.getMonth(), d.getDate() - 4)
    expect(t.now().dayIndex).toBe(before.dayIndex - 4)
    expect(t.now().hour).toBeCloseTo(10, 1)
    expect(days.at(-1)).toMatchObject({ dayIndex: before.dayIndex - 4, back: true })
  })

  it('midnight starts the new day by itself in the scaled clock', () => {
    const { t, days } = clock('scaled')
    t.reset()
    t.setHour(23.9)
    days.length = 0
    t.tick(0.2, false) // 0.2 real s × 3600 = 0.2 game hours later
    expect(days).toHaveLength(1)
    expect(days[0]).toMatchObject({ catchUp: false, back: false })
  })

  it('claims pay once per island, through saves and date changes', () => {
    const { t } = clock('real')
    t.reset()
    const key = `quests:task:${t.now().dayIndex}:fish`
    expect(t.claimed(key)).toBe(false)
    expect(t.claim(key)).toBe(true)
    expect(t.claim(key)).toBe(false)
    t.shift(-86_400_000)
    t.shift(86_400_000)
    expect(t.claim(key)).toBe(false)
    const saved = t.save()
    const other = clock('real').t
    other.load(saved)
    expect(other.claimed(key)).toBe(true)
    other.reset() // a new island
    expect(other.claimed(key)).toBe(false)
  })

  it('a date from before there were days to count is refused; the island, its date and its claims stay', () => {
    const { t, days } = clock('real')
    t.reset()
    t.shift(5 * 86_400_000)
    t.claim('quests:task:1')
    days.length = 0
    const today = t.now().dayIndex
    expect(() => t.setDate(2, 11, 25)).toThrow('такой даты не бывает')
    for (let i = 0; i < 3; i++) t.tick(0.016, false)
    expect(t.now().dayIndex).toBe(today)
    expect(days).toEqual([])
    expect(t.claimed('quests:task:1')).toBe(true)
    // the first year there is: a date like any other
    t.setDate(1970, 0, 2)
    t.tick(0.016, false)
    expect(t.now()).toMatchObject({ year: 1970, month: 0, day: 2 })
    expect(t.claimed('quests:task:1')).toBe(true)
  })

  it('an island saved on such a date (it could be set before) keeps its claims when it is loaded', () => {
    const { t } = clock('real')
    t.reset()
    t.claim('quests:task:1')
    const saved = { ...t.save(), offsetMs: new Date(2, 11, 25).setFullYear(2) - Date.now(), lastDayIndex: -718_000 }
    t.load(saved)
    t.flushCatchUp()
    for (let i = 0; i < 3; i++) t.tick(0.016, false)
    expect(t.claimed('quests:task:1')).toBe(true)
    t.setDate(2026, 5, 10)
    t.tick(0.016, false)
    expect(t.now()).toMatchObject({ year: 2026, month: 5, day: 10 })
    expect(t.claimed('quests:task:1')).toBe(true)
  })

  it('a save from a later date starts today again on load; v1 saves get empty claims', () => {
    const { t, days } = clock('real')
    t.reset()
    const saved = t.save()
    saved.lastDayIndex += 2 // saved "in the future" (the device clock went back)
    t.load(saved)
    t.flushCatchUp()
    expect(days).toEqual([{ dayIndex: t.now().dayIndex, catchUp: false, back: true }])
    expect(migrateSavedTime({ offsetMs: 5, scaledMs: 1, lastDayIndex: 3 })).toEqual({ offsetMs: 5, scaledMs: 1, lastDayIndex: 3, claims: [] })
  })
})
