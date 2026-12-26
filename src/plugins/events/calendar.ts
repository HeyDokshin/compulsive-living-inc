/** Is a calendar event on today, being prepared, and which year's is it? (pure, tested in tests/plugins/quests/quests.test.ts and tests/plugins/events/festival-calendar.test.ts) */
import { dayOf } from '@shared/days'

export type Hemisphere = 'north' | 'south'

export interface When {
  /** [month 1–12, day] inclusive range; may wrap over the new year (Dec 15 → Jan 7). */
  from?: [number, number]
  to?: [number, number]
  /** 0 = Sunday … 6 = Saturday. */
  weekdays?: number[]
  /** A seasonal event: its dates are the north's, the south has it half a year later. */
  season?: 'spring' | 'summer' | 'autumn' | 'winter'
  /** Days the guest comes early, to prepare. */
  prep?: number
}

export interface Day {
  month: number // 1–12
  day: number
  weekday: number
}

/** Days of each month in the calendar the festivals go by (no 29 February). */
const LENGTHS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
const YEAR = 365
const HALF = 6

const ord = (m: number, d: number) => m * 100 + d
/** The day's number in the year, 1–365 (29 February counts as 1 March). */
const dayOfYear = (m: number, d: number) => {
  let n = d
  for (let i = 0; i < m - 1; i++) n += LENGTHS[i]!
  return Math.min(n, YEAR)
}
const half = ([m, d]: [number, number]): [number, number] => {
  const month = ((m - 1 + HALF) % 12) + 1
  return [month, Math.min(d, LENGTHS[month - 1]!)]
}

/** The event's dates where the island is: a seasonal one moves by six months in the south. */
export function shifted(w: When, hemisphere: Hemisphere): When {
  if (hemisphere !== 'south' || !w.season || !w.from || !w.to) return w
  return { ...w, from: half(w.from), to: half(w.to) }
}

export function isOn(w: When, today: Day, hemisphere: Hemisphere = 'north'): boolean {
  if (w.weekdays && !w.weekdays.includes(today.weekday)) return false
  const s = shifted(w, hemisphere)
  if (s.from && s.to) {
    const t = ord(today.month, today.day)
    const a = ord(...s.from)
    const b = ord(...s.to)
    return a <= b ? t >= a && t <= b : t >= a || t <= b
  }
  return !!w.weekdays
}

/** `on` while the event is on, `prep` on the `lead` days before its first day (dated events only). */
export function phaseOf(w: When, today: Day, lead: number, hemisphere: Hemisphere): 'prep' | 'on' | null {
  if (isOn(w, today, hemisphere)) return 'on'
  const from = shifted(w, hemisphere).from
  if (!from || !w.to || lead <= 0) return null
  const ahead = (dayOfYear(...from) - dayOfYear(today.month, today.day) + YEAR) % YEAR
  return ahead >= 1 && ahead <= lead ? 'prep' : null
}

/**
 * The year of the current or the latest festival: the year its first day falls in. Its preparation
 * (`w.prep` days) and the days after the new year belong to it (31 Dec 2026 and 5 Jan 2027: 2026).
 */
export function yearOf(w: When, today: Day & { year: number }, hemisphere: Hemisphere): number {
  const from = shifted(w, hemisphere).from
  if (!from) return today.year
  const opens = dayOfYear(...from) - (w.prep ?? 0)
  const now = dayOfYear(today.month, today.day)
  // a festival early in January is prepared in the December before
  if (opens < 1) return now >= opens + YEAR ? today.year + 1 : today.year
  return now >= opens ? today.year : today.year - 1
}

/** The days (by their numbers) an event goes on without a break. */
export interface Run {
  from: number
  to: number
}

/** Its days that are on at `day`, or the next ones within a year from it (null: it has none). */
export function nextRun(w: When, day: number, hemisphere: Hemisphere): Run | null {
  const on = (d: number) => isOn(w, dayOf(d), hemisphere)
  let from = day
  while (!on(from)) if (++from > day + YEAR) return null
  let to = from
  while (on(from - 1) && from > day - YEAR) from--
  while (on(to + 1) && to < from + YEAR) to++
  return { from, to }
}
