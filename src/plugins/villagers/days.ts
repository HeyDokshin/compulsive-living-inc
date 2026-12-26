/** The neighbours as the calendar shows them: who settled in when, who comes, visits and leaves. */
import { registerStrings, t, type PluginApi, type Registries, type RegistryView } from '@sdk'
import type { VillagerDef, VillagerState } from './types'

registerStrings('ru', {
  'vd.moved': 'Новоселье: {name}',
  'vd.note.moved': 'С этого дня вы соседи.',
  'vd.comes': 'Новый сосед',
  'vd.note.comes': 'Кто-то собирается переехать на остров.',
  'vd.leaves': '{name} уезжает',
  'vd.note.leaves': 'Если жаль расставаться, поговорите до этого дня.',
  'vd.visits': 'В гостях: {name}',
  'vd.note.visits': 'Осматривает остров. Можно предложить остаться.',
  'vd.tourist': 'Приедет турист',
  'vd.note.tourist': 'Встретьте его на площади.',
})
registerStrings('en', {
  'vd.moved': 'Housewarming: {name}',
  'vd.note.moved': 'You have been neighbours since this day.',
  'vd.comes': 'A new neighbour',
  'vd.note.comes': 'Somebody is about to move to the island.',
  'vd.leaves': '{name} moves out',
  'vd.note.leaves': 'If you would rather they stayed, talk to them before this day.',
  'vd.visits': 'Visiting: {name}',
  'vd.note.visits': 'Looking round the island. You can ask them to stay.',
  'vd.tourist': 'A tourist comes',
  'vd.note.tourist': 'Meet them on the plaza.',
})

type CalendarEvent = ReturnType<Registries['calendar:events']['events']>[number]

const COLOR = '#c8456e'

interface Deps {
  defs: RegistryView<VillagerDef>
  state: { readonly value: VillagerState }
  /** Is there anybody to move in when the next day for it comes, or to come as a tourist? */
  expected(): boolean
  tourists(): boolean
  /** How many days a tourist stays. */
  stay: number
}

export function setupDays(api: PluginApi, { defs, state, expected, tourists, stay }: Deps): void {
  api.findRegistry('calendar:events')?.register({
    id: 'villagers:days',
    order: 20,
    events: () => {
      const out: CalendarEvent[] = []
      const today = api.time.dayIndex
      const name = (id: string) => t(defs.get(id)?.name ?? id)
      const add = (what: string, icon: string, from: number, to = from, id = '') => {
        const picture = `villagers:photo_${id.split(':').pop()}_default`
        out.push({
          id: `villagers:${what}:${id}`,
          name: t(`vd.${what}`, { name: id && name(id) }),
          note: t(`vd.note.${what}`),
          icon,
          item: id && api.registry('items').has(picture) ? picture : undefined,
          color: COLOR,
          from,
          to,
        })
      }
      const { residents, nextArrival, tourists: tour } = state.value
      for (const [id, r] of Object.entries(residents)) {
        add('moved', 'house', r.since, r.since, id)
        if (r.leaving >= today) add('leaves', 'bag', r.leaving, r.leaving, id)
      }
      if (nextArrival > today && expected()) add('comes', 'house', nextArrival)
      if (tour.here) add('visits', 'camera', tour.here.until - stay, tour.here.until - 1, tour.here.id)
      if (tour.next > today && tourists()) add('tourist', 'camera', tour.next)
      return out
    },
  })
}
