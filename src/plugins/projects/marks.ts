/** The projects on the map and in the morning's news. */
import { t, type Entity, type PluginApi } from '@sdk'
import type { ProjectDef, StageDef } from './defs'

interface Deps {
  order(): readonly ProjectDef[]
  over(p: ProjectDef): boolean
  started(p: ProjectDef): boolean
  current(p: ProjectDef): StageDef | undefined
  props: Iterable<Entity & { projectProp: { project: string; part: string } }>
  landmark(project: string): Entity | undefined
  greenhouse(): { x: number; z: number } | null | undefined
}

export function setupMarks(api: PluginApi, { order, over, started, current, props, landmark, greenhouse }: Deps): void {
  const marks = api.findRegistry('minimap:marks')
  const signs: Array<{ x: number; z: number; label: string }> = []
  marks?.register({
    id: 'projects:sign',
    color: '#e2b27f',
    icon: '🪧',
    label: 'pr.title',
    order: 7,
    always: true,
    places: () => {
      signs.length = 0
      for (const e of props) {
        const p = e.projectProp.part === 'sign' ? order().find((d) => d.id === e.projectProp.project) : undefined
        if (p && e.transform && !over(p)) signs.push({ x: e.transform.x, z: e.transform.z, label: p.title })
      }
      return signs
    },
  })
  for (const kind of ['dock', 'lookout'] as const)
    marks?.register({
      id: 'projects:' + kind,
      color: '#4785a7',
      icon: kind === 'dock' ? '⛵' : '🔭',
      label: kind === 'dock' ? 'pr.pier.title' : 'pr.stars.title',
      order: 8,
      always: true,
      places: () => order().flatMap((p) => (p.site?.kind === kind && over(p) && landmark(p.id)?.transform ? [landmark(p.id)!.transform!] : [])),
    })
  marks?.register({
    id: 'projects:glasshouse',
    color: '#47a78d',
    icon: '🌱',
    label: 'pr.greenhouse.title',
    order: 8,
    always: true,
    places: () => {
      const at = greenhouse()
      return at ? [at] : []
    },
  })
  api.findRegistry('daily:sections')?.register({
    id: 'projects:today',
    order: 27,
    line: () => {
      const p = order().find((x) => started(x) && current(x)) ?? order().find((x) => current(x))
      const stage = p && current(p)
      if (!p || !stage) return null
      return {
        icon: '🪧',
        text: started(p) ? t('pr.daily_now', { title: t(p.title), stage: t(stage.title) }) : t('pr.daily_new', { title: t(p.title) }),
      }
    },
  })
}
