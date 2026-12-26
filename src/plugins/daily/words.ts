/** What the morning is told in, on the card and by the storyteller alike. */
import { t } from '@sdk'
import type { DailyLine } from './index'

export function greeting(hour: number): string {
  if (hour < 5) return t('daily.greeting.night')
  if (hour < 12) return t('daily.greeting.morning')
  if (hour < 18) return t('daily.greeting.day')
  return t('daily.greeting.evening')
}

export const dateLabel = (ms: number) => new Date(ms).toLocaleDateString(t('daily.dateLocale'), { weekday: 'long', day: 'numeric', month: 'long' })

/** The lines there is room for, in their order: today's own first of all, then the others from the first on. */
export function pick(lines: readonly DailyLine[], room: number): readonly DailyLine[] {
  if (lines.length <= room) return lines
  let others = room - lines.filter((l) => l.today).length
  return lines.filter((l) => l.today || others-- > 0).slice(0, room)
}
