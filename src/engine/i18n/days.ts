/** Days of the calendar by their number (`time.dayIndex`), in the player's words. */
import { localeTag } from './i18n'

const DAY_MS = 86_400_000
const yearOf = (index: number) => new Date(index * DAY_MS).getUTCFullYear()
const said = (how: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(localeTag(), { ...how, timeZone: 'UTC' })

/** A day in words: «15 января», or as asked. */
export const sayDay = (index: number, how: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long' }): string => said(how).format(index * DAY_MS)

/** «12–15 декабря», «15 декабря – 7 января»; one day alone is only said. */
export function sayDays(from: number, to: number): string {
  // (over the New Year a range would say both years)
  if (yearOf(from) !== yearOf(to)) return `${sayDay(from)} – ${sayDay(to)}`
  return said({ day: 'numeric', month: 'long' }).formatRange(from * DAY_MS, to * DAY_MS)
}
