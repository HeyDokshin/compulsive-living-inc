/** Calendar math for the game clock (pure). Local time of the device, like cozy island games. */
import { t } from '../i18n/i18n'
import './strings'

export type Season = 'spring' | 'summer' | 'autumn' | 'winter'
export type Hemisphere = 'north' | 'south'

export interface GameDate {
  /** ms since the Unix epoch (game clock). */
  ms: number
  year: number
  /** 0–11 */
  month: number
  /** 1–31 */
  day: number
  /** 0 = Sunday … 6 = Saturday */
  weekday: number
  /** 0–24, fractional */
  hour: number
  minute: number
  /** Whole local days since the epoch: changes at local midnight. Use it to schedule "in 3 days". */
  dayIndex: number
  season: Season
}

const DAY_MS = 86_400_000

export function seasonOf(month: number, hemisphere: Hemisphere): Season {
  const north: Season[] = ['winter', 'winter', 'spring', 'spring', 'spring', 'summer', 'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter']
  const s = north[month]!
  if (hemisphere === 'north') return s
  return ({ winter: 'summer', summer: 'winter', spring: 'autumn', autumn: 'spring' } as const)[s]
}

/** The season of a day by its index (`localDayIndex`). */
export function seasonOfDay(dayIndex: number, hemisphere: Hemisphere): Season {
  return seasonOf(new Date(dayIndex * DAY_MS).getUTCMonth(), hemisphere)
}

/** Local day number: counts local midnights, so it is stable across DST changes. */
export function localDayIndex(d: Date): number {
  return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY_MS)
}

export function toGameDate(ms: number, hemisphere: Hemisphere = 'north'): GameDate {
  const d = new Date(ms)
  const month = d.getMonth()
  return {
    ms,
    year: d.getFullYear(),
    month,
    day: d.getDate(),
    weekday: d.getDay(),
    hour: d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600,
    minute: d.getMinutes(),
    dayIndex: localDayIndex(d),
    season: seasonOf(month, hemisphere),
  }
}

const WEEKDAYS = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб']
const MONTHS = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек']
export const SEASON_NAMES: Record<Season, string> = { spring: 'весна', summer: 'лето', autumn: 'осень', winter: 'зима' }

export function formatDate(g: GameDate): string {
  return `${WEEKDAYS[g.weekday]}, ${g.day} ${MONTHS[g.month]}`
}

export function formatTime(g: GameDate): string {
  return `${String(Math.floor(g.hour)).padStart(2, '0')}:${String(g.minute).padStart(2, '0')}`
}

const WEEKDAYS_LONG = ['Воскресенье', 'Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота']
const MONTHS_OF = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря']

/** The day in full, in two lines: 'Пятница,' and '26 ноября'. */
export function formatLongDate(g: GameDate): [string, string] {
  return [`${t(WEEKDAYS_LONG[g.weekday]!)},`, `${g.day} ${t(MONTHS_OF[g.month]!)}`]
}

/** Signs of the zodiac; [m] is the one a month starts in (January: Capricorn). */
const SIGNS = Array.from({ length: 12 }, (_, i) => `zodiac.${i}`)
/** Day of each month the next sign begins. */
const SIGN_STARTS = [20, 19, 21, 20, 21, 21, 23, 23, 23, 23, 22, 22]

export function zodiacOf(month: number, day: number): string {
  return t(day >= SIGN_STARTS[month]! ? SIGNS[(month + 1) % 12]! : SIGNS[month]!)
}

/** Days from one new moon to the next. */
const SYNODIC = 29.530588853
/** A new moon: 6 January 2000, 18:14 UTC. */
const NEW_MOON_MS = Date.UTC(2000, 0, 6, 18, 14)
export const MOON_PHASES = [
  'новолуние',
  'молодая луна',
  'первая четверть',
  'растущая луна',
  'полнолуние',
  'убывающая луна',
  'последняя четверть',
  'старая луна',
] as const

/** The moon's age in days since the last new moon (0…29.5). */
export function moonAge(ms: number): number {
  const d = (ms - NEW_MOON_MS) / DAY_MS
  return ((d % SYNODIC) + SYNODIC) % SYNODIC
}

/** The same as a share of the moon's month: 0 new, ½ full, towards 1 new again. */
export function moonShare(ms: number): number {
  return moonAge(ms) / SYNODIC
}

/** How full the moon is (0 new … 1 full): the lit share of its face. */
export function moonFull(ms: number): number {
  return (1 - Math.cos((2 * Math.PI * moonAge(ms)) / SYNODIC)) / 2
}

/** Which of the eight phases the moon is in (0 = new, 4 = full). */
export function moonPhase(ms: number): number {
  return Math.floor((moonAge(ms) / SYNODIC) * 8 + 0.5) % 8
}
