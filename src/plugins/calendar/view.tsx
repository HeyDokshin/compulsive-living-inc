/** The calendar's sheet: the month by days (or as a list), and beside it all that the chosen day brings. */
import { sayDay, t, ui, useEffect, useMemo, useRef, useState, type PluginApi, type Signal } from '@sdk'
import { dayOf, indexOfDay } from '@shared/days'
import type { CalendarEvent } from './index'
import { DayList, MonthList } from './lists'
import { fitted, monthOf, pageOf, placed, turned, type Month } from './month'

/** Heights the lines of a week are counted by (px; the sheet of styles draws them so): the number over them, one line, and one on a phone. */
const HEAD = 32
const LINE = 23
const SMALL_HEAD = 22
const SMALL_LINE = 7
/** A sheet narrower or lower than this has no room for words in a day: only their colours, and the day's list always beside. */
const NARROW = 720
const LOW = 400

interface Props {
  api: PluginApi
  start: number
  /** The chosen day's list is out (the way back folds it). */
  out: Signal<boolean>
  collect: (from: number, to: number) => CalendarEvent[]
}

/** How big an element is now. */
function useSize() {
  const ref = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const look = () => setSize({ w: el.clientWidth, h: el.clientHeight })
    look()
    const watch = new ResizeObserver(look)
    watch.observe(el)
    return () => watch.disconnect()
  }, [])
  return [ref, size] as const
}

export function Calendar({ api, start, out, collect }: Props) {
  const today = api.time.dayIndex
  const [chosen, setChosen] = useState(start)
  const [month, setMonth] = useState<Month>(() => monthOf(start))
  const [listed, setListed] = useState(false)
  const [reading, setReading] = useState<CalendarEvent | null>(null)
  const [body, size] = useSize()
  const small = size.w > 0 && (size.w < NARROW || size.h < LOW)
  const page = pageOf(month)
  const last = page.first + page.weeks * 7 - 1
  const events = useMemo(() => collect(page.first, last), [page.first, last])
  const go = (day: number) => {
    setMonth(monthOf(day))
    setChosen(day)
    setReading(null)
  }
  const pick = (day: number) => {
    setChosen(day)
    setReading(null)
  }
  const beside = small || out.value
  ui.useActions([
    reading ? reading.open && { button: 'go', label: t('cal.open') } : !listed && { button: 'go', label: t('cal.day') },
    !small && out.value && { button: 'back', label: t('cal.fold') },
    { button: 'y', label: t('cal.today'), key: 'KeyT', run: () => go(today) },
    { button: 'x', label: t(listed ? 'cal.grid' : 'cal.list'), key: 'KeyL', run: () => (setListed(!listed), setReading(null), (out.value = false)) },
    { button: 'pad', label: t('cal.turn'), turn: (dir) => go(turned(chosen, dir === 'left' ? -1 : dir === 'right' ? 1 : dir === 'up' ? -12 : 12)) },
  ])
  const first = indexOfDay(month.year, month.month, 1)
  const date = dayOf(chosen)
  return (
    <>
      <ui.Heading>
        <span class="cl-cal-head">
          <span class="cl-cal-leaf" aria-hidden="true">
            <b>{sayDay(chosen, { month: 'short' }).replace('.', '')}</b>
            <i>{date.day}</i>
          </span>
          <span class="cl-cal-title">
            {sayDay(first, { month: 'long' })} {month.year}
          </span>
        </span>
      </ui.Heading>
      <div class="cl-cal" ref={body} data-small={small || undefined}>
        {listed ? (
          <MonthList api={api} events={events} month={month} from={Math.max(chosen, first)} reading={reading} read={setReading} />
        ) : (
          <>
            <Grid
              {...{ events, month, chosen, today, small }}
              first={page.first}
              weeks={page.weeks}
              lit={!reading}
              onPick={pick}
              onPress={() => {
                // (its list is there already: into it)
                if (beside) body.current?.querySelector<HTMLElement>('.cl-cal-side .cl-cells')?.focus()
                else out.value = true
              }}
            />
            {beside && (
              <DayList
                key={chosen}
                api={api}
                day={chosen}
                events={events.filter((e) => e.from <= chosen && e.to >= chosen)}
                reading={reading}
                read={setReading}
              />
            )}
          </>
        )}
      </div>
    </>
  )
}

interface GridProps {
  events: CalendarEvent[]
  month: Month
  first: number
  weeks: number
  chosen: number
  today: number
  small: boolean
  /** The choice is among the days (not in the list beside them). */
  lit: boolean
  onPick: (day: number) => void
  /** The chosen one is pressed. */
  onPress: () => void
}

function Grid({ events, month, first, weeks, chosen, today, small, lit, onPick, onPress }: GridProps) {
  const [ref, size] = useSize()
  const was = useRef(true)
  const lines = Math.max(1, Math.floor((size.h / weeks - (small ? SMALL_HEAD : HEAD) - 3) / (small ? SMALL_LINE : LINE)))
  const begun = useRef(false)
  // another month, another day: the focus goes along, unless it is in the list beside
  useEffect(() => {
    const now = document.activeElement
    const opening = !begun.current
    begun.current = true
    if (!opening && now && now !== document.body && !ref.current?.contains(now)) return
    ref.current?.querySelector<HTMLElement>(`[data-day="${chosen}"]`)?.focus({ preventScroll: true })
  }, [chosen, first])
  const marks = events.filter((e) => e.mark)
  const lasting = events.filter((e) => !e.mark)
  return (
    <div class="cl-cal-grid">
      <div class="cl-cal-week-names" aria-hidden="true">
        {Array.from({ length: 7 }, (_, d) => (
          <span key={d}>{sayDay(first + d, { weekday: 'short' })}</span>
        ))}
      </div>
      <div class="cl-cal-weeks" ref={ref} role="grid" aria-label={sayDay(indexOfDay(month.year, month.month, 1), { month: 'long', year: 'numeric' })}>
        {Array.from({ length: weeks }, (_, w) => {
          const monday = first + w * 7
          const week = placed(lasting, monday)
          // (on a phone the day's list is always beside: what has no line there says nothing of it)
          const { shown, more } = small ? { shown: week.filter((p) => p.line < lines), more: [] } : fitted(week, lines)
          return (
            <div class="cl-cal-week" role="row" key={monday}>
              {Array.from({ length: 7 }, (_, d) => {
                const day = monday + d
                const mark = marks.find((e) => e.from === day)
                const on = lasting.filter((e) => e.from <= day && e.to >= day)
                return (
                  <button
                    type="button"
                    role="gridcell"
                    key={day}
                    class="cl-cal-day"
                    style={{ gridColumn: d + 1 }}
                    data-day={day}
                    data-away={dayOf(day).month !== month.month || undefined}
                    data-on={day === chosen || undefined}
                    aria-current={(day === chosen && lit) || undefined}
                    tabIndex={day === chosen ? 0 : -1}
                    aria-label={[sayDay(day), ...on.map((e) => e.name)].join('. ')}
                    onFocus={() => (day !== chosen || !lit) && onPick(day)}
                    onPointerDown={() => void (was.current = day === chosen)}
                    onClick={() => {
                      if (was.current || !small) onPress()
                      was.current = true
                    }}
                  >
                    <b data-today={day === today || undefined}>{dayOf(day).day}</b>
                    {mark && <ui.AnyIcon value={mark.icon} size={small ? 15 : 22} />}
                  </button>
                )
              })}
              {shown.map((p) => (
                <span
                  key={p.of.id}
                  class="cl-cal-chip"
                  data-long={p.of.to > p.of.from || undefined}
                  data-before={p.before || undefined}
                  data-after={p.after || undefined}
                  style={{ '--cal-tone': p.of.color ?? 'var(--sh-accent)', '--cal-line': p.line, gridColumn: `${p.at + 1} / span ${p.days}` }}
                >
                  <ui.AnyIcon value={p.of.icon} size={15} />
                  <em>{p.of.name}</em>
                </span>
              ))}
              {more.map(
                (n, d) =>
                  n > 0 && (
                    <small key={d} class="cl-cal-more" style={{ '--cal-line': lines - 1, gridColumn: d + 1 }}>
                      {t('cal.more', { n })}
                    </small>
                  ),
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
