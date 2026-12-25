/** What a project's stages put on the island: the deck in the ground, the things beside it. */
import type { PluginApi } from '@sdk'
import type { StageDef } from './defs'
import type { Cell, ProjectState } from './logic'
import { DECK } from './site'
import { besides, keepsWay, layable, widen, type Shore } from './route'

/** Every so many cells of the trail, and at which one the first stands. */
export interface Spacing {
  markerEvery: number
  lampEvery: number
  lampFirst: number
  benchEvery: number
  benchFirst: number
}

type Part = 'sign' | 'marker' | 'bench' | 'lamp'

/** What stands along the trail once these stages are done: the deck takes the place of the stakes. */
function standing(built: readonly StageDef[]): Part[] {
  let out: Part[] = []
  for (const { build } of built) {
    if (build === 'markers') out.push('marker')
    if (build === 'deck') out = out.filter((p) => p !== 'marker')
    if (build === 'furnish') out.push('lamp', 'bench')
  }
  return out
}

export function setupBuild(api: PluginApi, cfg: Spacing, earth: (x: number, y: number, z: number) => Record<string, string> | undefined) {
  const ours = api.entities.query('projectProp', 'transform')
  const propsOf = (project: string) => [...ours].filter((e) => e.projectProp.project === project)
  // the island's own: nobody's to carry away
  api.hooks.tap('decor:fixed', (is, { entity }) => is || !!entity.projectProp)

  /** Room for a thing that stays: in nobody's way, and not at a door (a building's ring is kept free). */
  const roomAt = (c: Cell, shore: Shore) => {
    const { clearance, step } = api.engineConfig.placement
    return api.placement.fits(c.x, c.z, { ground: ['#core:ground'], anywhere: true, apart: clearance }) !== null && keepsWay(c, shore, step)
  }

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
    const e = api.services.find('decor:pieces')?.place(id, variant, c.x, c.z, rotY) ?? null
    if (e) api.entities.set(e, 'projectProp', { project, part })
    return !!e
  }
  const stake = (project: string) => (c: Cell, rotY: number) => {
    const y = api.world.surfaceY(c.x, c.z)
    api.entities.spawn({
      transform: { x: c.x + 0.5, y, z: c.z + 0.5, rotY },
      model: { shape: 'voxel', ref: 'projects:stake', palette: earth(c.x, y, c.z), size: [1, 1, 1], color: '#c99560', anchor: 'bottom' },
      blocker: { w: 1, d: 1, h: 1, round: 0.15 },
      projectProp: { project, part: 'marker' },
    })
    return true
  }

  return {
    /** Planks on every cell of the route that can take them, but where they were taken up; `ground`: what the trail is laid on. */
    deck(state: ProjectState, shore: Shore, ground: string): void {
      const cells = widen(state.route)
      const known = (c: Cell) => state.deck?.find((d) => d.x === c.x && d.z === c.z)
      for (const c of layable(cells, shore)) {
        if (known(c)?.lifted) continue
        const y = shore.land(c.x, c.z)! - 1
        const before = api.world.getBlock(c.x, y, c.z)
        if (api.world.setBlock(c.x, y, c.z, DECK)) {
          api.placement.clear(c, {})
          ;(state.deck ??= []).push({ ...c, y, before, after: DECK, lifted: false })
        }
      }
      // on an island from before what lies under the planks was kept: the trail's own ground
      const blocks = api.registry('blocks')
      const before = blocks.all().find((b) => blocks.matches(b.id, ground))?.id
      const floor = (c: Cell) => state.site?.cells.some((f) => f.x === c.x && f.z === c.z)
      for (const c of cells) {
        const y = api.world.surfaceY(c.x, c.z) - 1
        if (before && api.world.getBlock(c.x, y, c.z) === DECK && !known(c) && !floor(c))
          (state.deck ??= []).push({ ...c, y, before, after: DECK, lifted: false })
      }
    },
    roomAt,
    /** The things the stages done so far put beside the trail; those that stand already stay as they are. */
    props(project: string, built: readonly StageDef[], route: readonly Cell[], shore: Shore, bench = 'natural'): void {
      const wanted = standing(built)
      const here = new Set<Part>()
      for (const e of propsOf(project)) {
        const { part } = e.projectProp
        if (part === 'glasshouse' || part === 'wall' || part === 'landmark') continue
        if (part === 'sign' || wanted.includes(part)) here.add(part)
        else api.entities.despawn(e)
      }
      const side = besides(widen(route), shore)
      const lay = (part: Part, every: number, first: number, put: (c: Cell, rotY: number) => boolean) => {
        if (wanted.includes(part) && !here.has(part)) along(route, side, every, first, (c, rotY) => roomAt(c, shore) && put(c, rotY))
      }
      lay('marker', cfg.markerEvery, 0, stake(project))
      lay('lamp', cfg.lampEvery, cfg.lampFirst, piece(project, 'lamp', 'decor:lamp', 'white'))
      lay('bench', cfg.benchEvery, cfg.benchFirst, piece(project, 'bench', 'decor:bench', bench))
    },
  }
}
