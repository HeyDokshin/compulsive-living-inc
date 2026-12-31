/** Where the story is met outside its own places: the tower and the hint circles on the map, a line of the morning's news. */
import { t, type PluginApi, type Signal } from '@sdk'
import { hintCircles, type Opens, type QuestDef, type Saved } from './defs'

interface Deps {
  state: Signal<Saved>
  cfg: { hintRadius: number }
  opened(what: Opens): boolean
  now(): QuestDef | null
  questTitle(q: QuestDef): string
}

export function storyMarks(api: PluginApi, d: Deps): void {
  const marks = api.findRegistry('minimap:marks')
  marks?.register({
    id: 'lighthouse:tower',
    color: '#e46a5c',
    icon: '🗼',
    label: 'lh.map.tower',
    order: 14,
    places: () => {
      const c = d.state.value.sites.lighthouse
      return c ? [{ x: c.x + 0.5, z: c.z + 0.5 }] : []
    },
  })
  marks?.register({
    id: 'lighthouse:hints',
    color: '#5a7a9a',
    label: 'lh.map.hints',
    order: 40,
    always: true,
    places: () => (d.opened('hints') ? hintCircles(d.state.value, d.cfg.hintRadius) : []),
  })
  api.findRegistry('daily:sections')?.register({
    id: 'lighthouse:story',
    order: 12,
    line: () => {
      const q = d.now()
      return q ? { icon: '🗼', text: t('lh.daily', { quest: d.questTitle(q) }) } : null
    },
  })
}
