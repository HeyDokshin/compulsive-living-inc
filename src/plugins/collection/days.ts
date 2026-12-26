/** The months of fish and bugs as the calendar shows them: the day they turn up, and the last one before they are gone. */
import { registerStrings, t, tn, type PluginApi } from '@sdk'
import { dayOf, indexOfDay } from '@shared/days'
import { monthOk } from './availability'
import type { SpeciesDef } from './index'

registerStrings('ru', {
  'coll.fish.come': 'Новые рыбы: {n}',
  'coll.fish.go': 'Рыбы уплывают: {n}',
  'coll.bug.come': 'Новые жучки: {n}',
  'coll.bug.go': 'Жучки прощаются: {n}',
  'coll.come': 'С сегодняшнего дня: {who}.',
  'coll.go': 'Последний день: {who}.',
  'coll.and': '{who} и ещё {rest}',
  'coll.unmet.one': '{n} незнакомый вид',
  'coll.unmet.few': '{n} незнакомых вида',
  'coll.unmet.other': '{n} незнакомых видов',
})
registerStrings('en', {
  'coll.fish.come': 'New fish: {n}',
  'coll.fish.go': 'Fish leaving: {n}',
  'coll.bug.come': 'New bugs: {n}',
  'coll.bug.go': 'Bugs leaving: {n}',
  'coll.come': 'From today: {who}.',
  'coll.go': 'The last day: {who}.',
  'coll.and': '{who} and {rest}',
  'coll.unmet.one': '{n} kind you have not met',
  'coll.unmet.other': '{n} kinds you have not met',
})

const SIGNS = { fish: { icon: 'fish', color: '#2c7fb8' }, bug: { icon: 'butterfly', color: '#8a5cc9' } } as const

export function setupDays(api: PluginApi, all: (kind: 'fish' | 'bug') => SpeciesDef[], known: (id: string) => boolean): void {
  /** Those met already by name; of the others only how many. */
  const who = (list: SpeciesDef[]) => {
    const names = list.filter((s) => known(s.id)).map((s) => t(s.name).toLowerCase())
    const rest = list.length - names.length
    const unmet = rest ? tn('coll.unmet', rest) : ''
    return names.length && unmet ? t('coll.and', { who: names.join(', '), rest: unmet }) : names.join(', ') || unmet
  }
  api.findRegistry('calendar:events')?.register({
    id: 'collection:seasons',
    order: 40,
    events: (from, to) => {
      const south = api.engineConfig.time.hemisphere
      const lives = (s: SpeciesDef, month: number) => monthOk(s.months, (month + 11) % 12, south)
      const out = []
      for (let day = from; day <= to; day++) {
        const { year, month, day: d } = dayOf(day)
        const what = d === 1 ? 'come' : indexOfDay(year, month + 1, 1) - 1 === day ? 'go' : null
        if (!what) continue
        for (const kind of ['fish', 'bug'] as const) {
          const list = all(kind).filter((s) => lives(s, month) && !lives(s, what === 'come' ? month - 1 : month + 1))
          if (!list.length) continue
          out.push({
            ...SIGNS[kind],
            id: `collection:${kind}:${what}:${day}`,
            name: t(`coll.${kind}.${what}`, { n: list.length }),
            note: t(`coll.${what}`, { who: who(list) }),
            item: list.find((s) => known(s.id))?.id,
            from: day,
            to: day,
          })
        }
      }
      return out
    },
  })
}
