/** The builders' mornings in the calendar: what the island paid for and when it stands. */
import { registerStrings, t, type PluginApi, type RegistryView } from '@sdk'
import type { ProjectDef, QuestState } from './index'

registerStrings('ru', {
  'q.built': '{name}: стройка окончена',
  'q.built.note': 'Строители обещают закончить к утру.',
})
registerStrings('en', {
  'q.built': '{name}: the building is done',
  'q.built.note': 'The builders promise to finish by the morning.',
})

export function setupDays(api: PluginApi, projects: RegistryView<ProjectDef>, state: { readonly value: QuestState }): void {
  api.findRegistry('calendar:events')?.register({
    id: 'quests:builders',
    order: 30,
    events: () =>
      Object.entries(state.value.projects).flatMap(([id, p]) => {
        const def = projects.get(id)
        if (p.state !== 'funded' || !def) return []
        return [{ id, name: t('q.built', { name: t(def.name) }), note: t('q.built.note'), icon: 'crane', color: '#b07a1e', from: p.day, to: p.day }]
      }),
  })
}
