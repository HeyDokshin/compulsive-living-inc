/**
 * What is told of the projects: one piece of news for each, however many of its stages came up since the last one. The
 * newest stage has its scene, the ones before it are named in passing, and the camera goes to look at it.
 */
import { t, type PluginApi } from '@sdk'
import { listOf } from '@shared/listOf'
import type { Place } from '@shared/place'
import type { ProjectDef, StageDef } from './defs'
import type { Cell, ProjectState } from './logic'

/** So many cells of a trail are looked at, in its middle. */
const STRETCH = 9
/** How high a building, a mast and what stands by a trail are (blocks). */
const HEIGHTS = { house: 4.6, lookout: 2, dock: 2.6, trail: 1.2 } as const

/** Where to look for what a stage put up (pure): where the building stands or is pegged out, else the trail. */
export function placeOf(p: Pick<ProjectDef, 'site'>, state: Pick<ProjectState, 'site' | 'route'>, y: (c: Cell) => number): Place | undefined {
  const site = state.site
  const mid = Math.floor(state.route.length / 2)
  const half = Math.floor(STRETCH / 2)
  const cells: readonly Cell[] = site ? site.cells : state.route.slice(Math.max(0, mid - half), mid + half + 1)
  if (!cells.length) return undefined
  const xs = cells.map((c) => c.x)
  const zs = cells.map((c) => c.z)
  const w = Math.max(...xs) - Math.min(...xs) + 1
  const d = Math.max(...zs) - Math.min(...zs) + 1
  const x = Math.min(...xs) + w / 2
  const z = Math.min(...zs) + d / 2
  const kind = site ? p.site!.kind : 'trail'
  // a building looks where one comes in from (a pier: from the shore, along it), a trail is seen along its length
  const from = site ? site.entrance : cells[0]!
  const front = Math.atan2(from.x + 0.5 - x, from.z + 0.5 - z)
  return { x, z, y: y(cells[Math.floor(cells.length / 2)]!), reach: Math.max(w, d) / 2, height: HEIGHTS[kind], front, bothWays: !site }
}

/** `heard`: something was told, which is to be saved. */
export function setupNews(api: PluginApi, stagesOf: (p: ProjectDef) => readonly StageDef[], stateOf: (p: ProjectDef) => ProjectState, heard: () => void) {
  /** Stage `n` stands (its rewards are given, and it is saved): it is told when there is a moment for it. */
  return (p: ProjectDef, n: number): void => {
    const stages = stagesOf(p)
    const stage = stages[n]!
    // (of this island: another may have been loaded by the time it is told)
    const state = stateOf(p)
    const passed = stages.slice(state.told, n)
    // (stakes alone are not worth a sentence: what is told of stands in their place)
    const before = passed.length === 1 && passed[0]!.build === 'markers' ? [] : passed.flatMap((s) => (s.did ? [t(s.did)] : []))
    void api.services
      .get('scenes:play')
      .tell({
        topic: 'projects',
        order: p.order,
        teller: 'kapa',
        script: stage.scene,
        key: p.id,
        facts: {
          what: p.what && t(p.what),
          done: n === stages.length - 1,
          place: placeOf(p, state, (c) => api.world.surfaceY(c.x, c.z)),
        },
        vars: { before: before.length ? t((before.length > 1 && p.before) || 'pr.before', { list: listOf(before, t('pr.and')) }) : '' },
      })
      .then(() => {
        if (stateOf(p) !== state || state.told > n) return
        state.told = n + 1
        heard()
      })
      .catch((e: unknown) => api.log.warn(`projects: scene ${stage.scene}`, e))
  }
}
