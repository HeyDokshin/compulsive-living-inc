/** What happens, in rows with pictures: on one day (beside the month), or all through the month with the chosen thing large. */
import { sayDay, sayDays, t, ui, useEffect, type PluginApi } from '@sdk'
import { dayOf, indexOfDay } from '@shared/days'
import type { CalendarEvent } from './index'
import type { Month } from './month'

/** How large a thing is drawn when it is looked at (px). */
const LARGE = 340

const until = (e: CalendarEvent) => (e.to > e.from ? sayDays(e.from, e.to) : undefined)

interface Reading {
  api: PluginApi
  events: CalendarEvent[]
  /** What is chosen in the list. */
  reading: CalendarEvent | null
  read: (e: CalendarEvent) => void
}

export function DayList(props: Reading & { day: number }) {
  const { api, day } = props
  const mark = props.events.find((e) => e.mark)
  const things = props.events.filter((e) => !e.mark)
  return (
    <div class="cl-cal-side">
      <ui.Frame sunk>
        <div class="cl-cal-date">
          <b>{dayOf(day).day}</b>
          <span>
            {sayDay(day, { weekday: 'long' })}
            {mark && <small>{mark.note ?? mark.name}</small>}
          </span>
          {mark && <ui.AnyIcon value={mark.icon} size={38} />}
        </div>
        {things.length ? (
          <ui.List label={sayDay(day)}>
            {things.map((e) => (
              <ui.Row
                key={e.id}
                icon={<ui.Picture api={api} item={e.item} icon={e.icon} color={e.color} size={44} />}
                name={e.name}
                note={e.note ?? until(e)}
                chosen={props.reading?.id === e.id}
                onChoose={() => props.read(e)}
                onUse={e.open}
              />
            ))}
          </ui.List>
        ) : (
          <ui.Empty icon="sun">{t('cal.empty')}</ui.Empty>
        )}
      </ui.Frame>
    </div>
  )
}

/** The month from top to bottom: each thing once, under the day it begins on. `from`: the first day one looks for. */
export function MonthList({ api, events, month, from, reading, read }: Reading & { month: Month; from: number }) {
  const first = indexOfDay(month.year, month.month, 1)
  const last = indexOfDay(month.year, month.month + 1, 1) - 1
  const list = events
    .filter((e) => !e.mark && e.to >= first && e.from <= last)
    .map((e) => ({ e, day: Math.max(e.from, first) }))
    .sort((a, b) => a.day - b.day)
  const now = reading ?? (list.find((x) => x.e.to >= from) ?? list[0])?.e
  useEffect(() => {
    if (now && !reading) read(now)
  }, [first])
  if (!now) return <ui.Empty icon="calendar">{t('cal.emptyMonth')}</ui.Empty>
  return (
    <>
      <ui.Frame grow={1.5}>
        <ui.List key={first} label={t('cal.title')}>
          {list.map(({ e, day }, i) => [
            day !== list[i - 1]?.day && <h3 key={day}>{sayDay(day, { weekday: 'long', day: 'numeric', month: 'long' })}</h3>,
            <ui.Row
              key={e.id}
              icon={<ui.Picture api={api} item={e.item} icon={e.icon} color={e.color} size={44} />}
              name={e.name}
              note={until(e)}
              chosen={e.id === now.id}
              onChoose={() => read(e)}
              onUse={e.open}
            />,
          ])}
        </ui.List>
      </ui.Frame>
      <ui.Frame sunk>
        <ui.Look picture={<ui.Picture key={now.id} api={api} item={now.item} icon={now.icon} color={now.color} size={LARGE} />} name={now.name} text={now.note}>
          <p>{sayDays(now.from, now.to)}</p>
        </ui.Look>
      </ui.Frame>
    </>
  )
}
