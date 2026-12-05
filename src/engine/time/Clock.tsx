import { signal } from '@preact/signals'
import { useEffect, useState } from 'preact/hooks'
import type { Game } from '../Game'
import { Quiet } from '../ui/components'
import { formatLongDate, formatTime, MOON_PHASES, moonPhase, zodiacOf } from './calendar'

/** Bumped when the player taps the clock: the date card shows for a while. */
const asked = signal(0)

function useTick(ms: number): void {
  const [, tick] = useState(0)
  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), ms)
    return () => clearInterval(id)
  }, [ms])
}

/**
 * The HUD clock: a glass pill with the time. `top` — small, in the middle of the top edge (the
 * minimal layout, phones); `corner` — big, bottom right (the comfortable layout). The theme shows
 * the one that fits. A tap shows the date card.
 */
export function ClockPill({ game, place }: { game: Game; place: 'top' | 'corner' }) {
  useTick(1000)
  if (!game.engineConfig.debug.showClock) return null
  const g = game.time.now()
  const [day, date] = formatLongDate(g)
  return (
    <button type="button" class={`cl-clock cl-clock-${place} cl-glass`} title={`${day} ${date}`} onClick={() => asked.value++}>
      {formatTime(g)}
    </button>
  )
}

/** The day in full above the dock — the weekday and date, the zodiac sign and the moon — when a new day starts or the clock is tapped. */
export function DateCard({ game }: { game: Game }) {
  useTick(30_000)
  if (!game.engineConfig.debug.showClock) return null
  const g = game.time.now()
  const [day, date] = formatLongDate(g)
  return (
    <Quiet watch={`${g.dayIndex}:${asked.value}`} seconds={6}>
      <div class="cl-date-card cl-glass">
        <div class="cl-date-title">
          {day}
          <br />
          {date}
        </div>
        <div class="cl-date-sub">
          {zodiacOf(g.month, g.day)}, {MOON_PHASES[moonPhase(g.ms)]}
        </div>
      </div>
    </Quiet>
  )
}
