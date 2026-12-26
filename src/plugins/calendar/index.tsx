/**
 * The calendar: a month on one sheet, each day with what it brings. It knows nothing of that itself — whoever knows
 * puts a source into `calendar:events` (festivals and guests, the seasons of fish and bugs, neighbours, builders,
 * the weather of the next days; a mod's own):
 *
 *   api.findRegistry('calendar:events')?.register({
 *     id: 'my:moon', order: 50,
 *     events: (from, to) => [{ id: 'my:full', name: 'Полнолуние', icon: 'moon', from: day, to: day }],
 *   })
 */
import { definePlugin, signal, t, type RegistryEntry } from '@sdk'
import { indexOfDay } from '@shared/days'
import { CALENDAR_CSS } from './css'
import { Calendar } from './view'
import './strings'

export interface CalendarEvent {
  id: string
  /** What it is, in the player's language, and a line about it. */
  name: string
  note?: string
  /** One of our pictures, an address of one or an emoji; or a thing (its id), whose own picture shows where there is room. */
  icon: string
  item?: string
  color?: string
  /** The days it goes on (`dayIndex`), the last one included; the calendar asks for a page and shows what falls on it. */
  from: number
  to: number
  /** It is of the day itself (its weather): beside the number, not on a line. */
  mark?: boolean
  /** Where one reads more, or does something about it. */
  open?: () => void
}

/** Whoever knows what happens on which day. */
export interface CalendarSource extends RegistryEntry {
  order: number
  /** What falls on the days from … to (asked anew each time a page is opened). */
  events(from: number, to: number): CalendarEvent[]
}

declare module '@sdk' {
  interface Registries {
    'calendar:events': CalendarSource
  }
  interface Services {
    /** Opens the calendar at a day. */
    'calendar:show': (dayIndex: number) => void
  }
}

const WINDOW = 'calendar:month'

export default definePlugin({
  id: 'calendar',
  version: '0.1.0',
  description: 'The calendar: a month on one sheet, each day with what it brings',

  setup(api) {
    const sources = api.createRegistry<CalendarSource>('calendar:events')
    const style = document.createElement('style')
    style.textContent = CALENDAR_CSS
    document.head.append(style)
    api.onDispose(() => style.remove())

    /** The day the calendar opens at (null: today), and whether the chosen day's list is out. */
    const at = signal<number | null>(null)
    const out = signal(false)
    const collect = (from: number, to: number): CalendarEvent[] =>
      sources
        .all()
        .sort((a, b) => a.order - b.order)
        .flatMap((s) => {
          try {
            return s.events(from, to).filter((e) => e.from <= to && e.to >= from)
          } catch (e) {
            api.log.warn(`calendar source "${s.id}" failed:`, e)
            return []
          }
        })
    api.ui.window({
      id: WINDOW,
      title: 'cal.title',
      sheet: 'full',
      onBack: () => {
        const was = out.value
        out.value = false
        return was
      },
      component: () => <Calendar api={api} start={at.peek() ?? api.time.dayIndex} out={out} collect={collect} />,
    })
    api.events.on('ui:closed', ({ id }) => {
      if (id !== WINDOW) return
      at.value = null
      out.value = false
    })
    const show = (day: number) => {
      at.value = day
      api.ui.open(WINDOW)
    }
    api.services.provide('calendar:show', show)
    api.commands.register({
      name: 'calendar',
      description: t('cal.command'),
      usage: '[YYYY-MM-DD]',
      run: ([date]) => {
        const [y, m, d] = (date ?? '').split('-').map(Number)
        show(y && m && d ? indexOfDay(y, m, d) : api.time.dayIndex)
      },
    })
  },
})
