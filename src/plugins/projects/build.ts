/** What a project's stages put on the island: the deck in the ground, the things beside it. */
import type { PluginApi } from '@sdk'
import type { Cell, ProjectState } from './logic'
import { besides, layable, widen, type Shore } from './route'

/** Every so many cells of the trail. */
export interface Spacing {
  markerEvery: number
  lampEvery: number
  benchEvery: number
}

type Part = 'sign' | 'marker' | 'bench' | 'lamp'

const DECK = 'projects:boardwalk'

export function setupBuild(api: PluginApi, cfg: Spacing) {
  const ours = api.entities.world.with('projectProp', 'transform')
  const propsOf = (project: string) => [...ours].filter((e) => e.projectProp.project === project)
  // the island's own: nobody's to carry away
  api.hooks.tap('decor:canTake', (ok, { entity }) => ok && !entity.projectProp)
  api.hooks.tap('decor:canPush', (ok, { entity }) => ok && !entity.projectProp)

  /** Every so many cells try one thing in the free cells beside the trail, turned to it; no room — at the next cell. */
  const along = (route: readonly Cell[], side: readonly Cell[], every: number, first: number, put: (c: Cell, rotY: number) => boolean) => {
    let wait = first
    for (const r of route) {
      if (wait-- > 0) continue
      const done = side.some((c) => Math.abs(c.x - r.x) + Math.abs(c.z - r.z) <= 2 && put(c, Math.atan2(r.x - c.x, r.z - c.z)))
      wait = done ? every - 1 : 0
    }
  }
  const piece = (project: string, part: Part, id: string, variant: string) => (c: Cell, rotY: number) => {
    // through `decor`: only its pieces shine in the evening
    const e = api.services.has('decor:pieces') ? api.services.get('decor:pieces').place(id, variant, c.x, c.z, rotY) : null
    if (e) api.entities.world.addComponent(e, 'projectProp', { project, part })
    return !!e
  }
  const stake = (project: string) => (c: Cell, rotY: number) => {
    if (api.placement.fits(c.x, c.z, { ground: ['#core:ground'], anywhere: true }) === null) return false
    api.entities.spawn({
      transform: { x: c.x + 0.5, y: api.world.surfaceY(c.x, c.z), z: c.z + 0.5, rotY },
      model: { shape: 'voxel', ref: 'projects:stake', size: [1, 1, 1], color: '#c99560', anchor: 'bottom' },
      blocker: { w: 1, d: 1, h: 1, round: 0.15 },
      projectProp: { project, part: 'marker' },
    })
    return true
  }

  return {
    /** Planks on every cell of the route that can take them. */
    deck(route: readonly Cell[], shore: Shore): void {
      for (const c of layable(widen(route), shore)) {
        api.placement.clear(c, {})
        api.world.setBlock(c.x, shore.land(c.x, c.z)! - 1, c.z, DECK)
      }
    },
    /** The things of the stage shown last; those that stand already stay as they are. */
    props(project: string, s: ProjectState, shore: Shore): void {
      const now: Part[] = s.shown === 1 ? ['marker'] : s.shown >= 3 ? ['bench', 'lamp'] : []
      const here = propsOf(project).filter((e) => e.projectProp.part !== 'sign')
      if (now.length && here.some((e) => now.includes(e.projectProp.part))) return
      for (const e of here) api.entities.despawn(e)
      if (!now.length) return
      const side = besides(widen(s.route), shore)
      if (s.shown === 1) return along(s.route, side, cfg.markerEvery, 0, stake(project))
      along(s.route, side, cfg.lampEvery, 1, piece(project, 'lamp', 'decor:lamp', 'white'))
      along(s.route, side, cfg.benchEvery, 3, piece(project, 'bench', 'decor:bench', 'natural'))
    },
  }
}
