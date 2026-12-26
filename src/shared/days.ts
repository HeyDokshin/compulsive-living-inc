/** Days by their number (`api.time.dayIndex`): the date of one, and the number of a date (said in words: `sayDay` of the SDK). */

const DAY_MS = 86_400_000

export interface DayOf {
  year: number
  /** 1–12 */
  month: number
  day: number
  /** 0 = Sunday … 6 = Saturday */
  weekday: number
}

export function dayOf(index: number): DayOf {
  const d = new Date(index * DAY_MS)
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), weekday: d.getUTCDay() }
}

/** (a month past the year's end, or before its beginning, is the next or the last year's) */
export const indexOfDay = (year: number, month: number, day: number): number => Math.round(Date.UTC(year, month - 1, day) / DAY_MS)
