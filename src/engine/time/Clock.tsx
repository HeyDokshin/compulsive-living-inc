import { effect, signal } from '@preact/signals'
import { useEffect, useState } from 'preact/hooks'
import type { Game } from '../Game'
import { t } from '../i18n/i18n'
import { useGlass } from '../ui/glass'
import { formatLongDate, formatTime, MOON_PHASES, moonPhase, zodiacOf } from './calendar'

/** The calendar is out: only a tap on the clock brings it (another tap, walking or a while puts it away). */
const calendarOpen = signal(false)
/** Seconds the calendar stays out by itself. */
const CALENDAR_SECONDS = 8
let closeTimer = 0

export function toggleCalendar(): void {
  window.clearTimeout(closeTimer)
  calendarOpen.value = !calendarOpen.value
  if (calendarOpen.value) closeTimer = window.setTimeout(() => (calendarOpen.value = false), CALENDAR_SECONDS * 1000)
}

function useTick(ms: number): void {
  const [, tick] = useState(0)
  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), ms)
    return () => clearInterval(id)
  }, [ms])
}

/** Monday first, as the week is printed in the calendar. */
const WEEK = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']

/**
 * The HUD clock: a glass pill with the time. `corner` — under the map, between the camera's turn
 * buttons (the comfortable layout); `top` — small, in the middle of the top edge (the minimal layout,
 * phones). The theme shows the one that fits. A tap shows (or puts away) the calendar.
 */
export function ClockPill({ game, place }: { game: Game; place: 'top' | 'corner' }) {
  useTick(1000)
  const glass = useGlass()
  if (!game.engineConfig.debug.showClock) return null
  const g = game.time.now()
  const [day, date] = formatLongDate(g)
  return (
    <button
      type="button"
      ref={glass}
      class={`cl-clock cl-clock-${place} cl-lg`}
      title={`${day} ${date}`}
      aria-expanded={calendarOpen.value}
      onClick={toggleCalendar}
    >
      {formatTime(g)}
    </button>
  )
}

/**
 * The calendar card: the date, the zodiac sign and the moon, the week with today ringed. It is out
 * only when the clock is tapped — in the top right corner on a big screen, over the top on a phone
 * (the time on it) — and goes when tapped again, when the player walks off, or after a while.
 */
export function DateCard({ game }: { game: Game }) {
  useTick(30_000)
  const glass = useGlass()
  // walking off puts it away
  useEffect(
    () =>
      effect(() => {
        if (game.ui.hush.value && calendarOpen.peek()) toggleCalendar()
      }),
    [game],
  )
  if (!game.engineConfig.debug.showClock) return null
  const g = game.time.now()
  const today = (g.weekday + 6) % 7
  return (
    <div class="cl-date-wrap" data-open={calendarOpen.value || undefined}>
      <div class="cl-date-card cl-lg" ref={glass} onClick={toggleCalendar}>
        <div class="cl-date-time">{formatTime(g)}</div>
        <div class="cl-date-title">{formatLongDate(g)[1]}</div>
        <div class="cl-date-sub">
          {zodiacOf(g.month, g.day)}, {t(MOON_PHASES[moonPhase(g.ms)]!)}
        </div>
        <div class="cl-date-week">
          {WEEK.map((d, i) => (
            <span key={d} class={i === today ? 'on' : undefined}>
              {t(d)}
            </span>
          ))}
        </div>
      </div>
    </div>
  )
}
