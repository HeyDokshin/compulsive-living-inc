/** The weather of a day in words: for the morning note, and for the calendar while it is known ahead. */
import { t, type PluginApi } from '@sdk'
import type { WeatherDef } from './types'

type AtHour = (hour: number, day: number) => WeatherDef | undefined

/** «Утром и днём ясно, вечером дождь.»; null: nothing is known of it. */
export function sayWeather(day: number, at: AtHour): string | null {
  const groups: Array<[string[], WeatherDef]> = []
  for (const [when, hour] of [
    [t('утром'), 8],
    [t('днём'), 13],
    [t('вечером'), 19],
  ] as const) {
    const w = at(hour, day)
    if (!w) continue
    const last = groups.at(-1)
    if (last?.[1].id === w.id) last[0].push(when)
    else groups.push([[when], w])
  }
  if (!groups.length) return null
  const text =
    groups.length === 1
      ? t('Весь день {v}', { v: t(groups[0]![1].name).toLowerCase() })
      : groups.map(([w, d]) => `${w.join(t(' и '))} ${t(d.name).toLowerCase()}`).join(', ')
  return text[0]!.toUpperCase() + text.slice(1) + '.'
}

/** `known`: for how many days from today the calendar tells the weather. */
export function setupDays(api: PluginApi, cfg: { known: number }, at: AtHour): void {
  api.findRegistry('calendar:events')?.register({
    id: 'weather:days',
    order: 0,
    events: () =>
      Array.from({ length: cfg.known }, (_, i) => api.time.dayIndex + i).flatMap((day) => {
        const w = at(13, day)
        return w ? [{ id: `weather:${day}`, name: t(w.name), note: sayWeather(day, at) ?? undefined, icon: w.icon, from: day, to: day, mark: true }] : []
      }),
  })
}
