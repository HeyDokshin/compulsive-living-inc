/** The events as the calendar shows them: a festival on all its days, its guest's coming, a market on the days it has the plaza. */
import { registerStrings, t, type PluginApi, type RegistryView } from '@sdk'
import { dayOf } from '@shared/days'
import { isOn, nextRun } from './calendar'
import type { EventDef, GuestDef } from './index'

registerStrings('ru', {
  'ev.comes': 'Гость: {name}',
  'ev.comes.note': 'Приезжает готовить праздник «{event}».',
})
registerStrings('en', {
  'ev.comes': 'Guest: {name}',
  'ev.comes.note': 'Comes to prepare “{event}”.',
})

const JOURNAL = 'festivals:journal'

/** «Снежный день! Пип привезла…» beside the name «Снежный день» is only what Pip has brought. */
export function aboutOf(e: Pick<EventDef, 'name' | 'note'>): string {
  const note = t(e.note)
  const name = `${t(e.name)}! `
  return note.startsWith(name) ? note.slice(name.length) : note
}

export function setupDays(api: PluginApi, calendar: RegistryView<EventDef>, guests: RegistryView<GuestDef>): void {
  api.findRegistry('calendar:events')?.register({
    id: 'events:days',
    order: 10,
    events: (from, to) => {
      const hemisphere = api.engineConfig.time.hemisphere
      const dated = calendar.all().filter((e) => e.from)
      const busy = (day: number) => dated.some((e) => isOn(e, dayOf(day), hemisphere))
      const open = api.ui.hasWindow(JOURNAL) ? () => api.ui.open(JOURNAL) : undefined
      return calendar.all().flatMap((e) => {
        const look = { name: t(e.name), note: aboutOf(e), icon: e.icon, color: e.color }
        const guest = e.guest ? guests.get(e.guest) : undefined
        const out = []
        for (let day = from; day <= to;) {
          const run = nextRun(e, day, hemisphere)
          // (its guest may come before the page's end though the festival is on the next one)
          const comes = run ? run.from - (e.prep ?? 0) : to + 1
          if (!run || comes > to) break
          day = run.to + 1
          if (e.weekdays && busy(run.from)) continue
          out.push({ ...look, ...run, id: `${e.id}:${run.from}`, open: e.from && open })
          if (e.prep && guest)
            out.push({
              id: `${e.id}:guest:${comes}`,
              name: t('ev.comes', { name: t(guest.name) }),
              note: t('ev.comes.note', { event: t(e.name) }),
              icon: 'bag',
              color: e.color,
              from: comes,
              to: comes,
            })
        }
        return out
      })
    },
  })
}
