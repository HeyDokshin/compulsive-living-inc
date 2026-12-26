/** The month as it is laid out: its weeks, and in each week a line for everything that goes on (pure, tested in tests/plugins/calendar/month.test.ts). */
import { dayOf, indexOfDay } from '@shared/days'

export interface Month {
  year: number
  /** 1–12 */
  month: number
}

export const monthOf = (day: number): Month => {
  const { year, month } = dayOf(day)
  return { year, month }
}

/** The day a month's page begins with (a Monday, maybe of the month before), and how many weeks are on it. */
export function pageOf({ year, month }: Month): { first: number; weeks: number } {
  const one = indexOfDay(year, month, 1)
  const first = one - ((dayOf(one).weekday + 6) % 7)
  return { first, weeks: Math.ceil((indexOfDay(year, month + 1, 1) - first) / 7) }
}

/** The same day so many months on; a month too short for it has its last one. */
export function turned(day: number, months: number): number {
  const { year, month, day: d } = dayOf(day)
  const last = indexOfDay(year, month + months + 1, 1) - 1
  return Math.min(indexOfDay(year, month + months, 1) + d - 1, last)
}

export interface Span {
  /** Day numbers, the last one included. */
  from: number
  to: number
}

export interface Placed<T> {
  of: T
  /** Its line under the numbers (0: the first), the day of the week it begins on here and for how many it goes. */
  line: number
  at: number
  days: number
  /** It began before this week / goes on after it. */
  before: boolean
  after: boolean
}

/** What goes on in the week from `monday`, each thing on a line of its own: long ones first, then in the order given. */
export function placed<T extends Span>(all: readonly T[], monday: number): Array<Placed<T>> {
  const here = all.filter((e) => e.from <= monday + 6 && e.to >= monday)
  here.sort((a, b) => Number(b.to > b.from) - Number(a.to > a.from) || a.from - b.from)
  const taken: boolean[][] = []
  return here.map((of) => {
    const at = Math.max(0, of.from - monday)
    const end = Math.min(6, of.to - monday)
    let line = 0
    const busy = (row: boolean[] | undefined) => row?.slice(at, end + 1).some(Boolean)
    while (busy(taken[line])) line++
    const row = (taken[line] ??= [])
    for (let d = at; d <= end; d++) row[d] = true
    return { of, line, at, days: end - at + 1, before: of.from < monday, after: of.to > monday + 6 }
  })
}

/** Those there is room for on so many lines; a day with more of them says how many (`more`) on its last line. */
export function fitted<T>(week: ReadonlyArray<Placed<T>>, lines: number): { shown: Array<Placed<T>>; more: number[] } {
  const count = Array.from({ length: 7 }, (_, d) => week.filter((p) => p.at <= d && d < p.at + p.days))
  const over = (d: number) => count[d]!.some((p) => p.line >= lines)
  const shown = week.filter((p) => {
    if (p.line >= lines) return false
    if (p.line < lines - 1) return true
    // (the last line is where the days that are too full say so)
    for (let d = p.at; d < p.at + p.days; d++) if (over(d)) return false
    return true
  })
  return { shown, more: count.map((on) => on.filter((p) => !shown.includes(p)).length) }
}
