/** A trail's planks taken up again with a shovel, cell by cell: they go to whoever lifts them, and the project stays done. */
import { t, type InteractionContext, type PluginApi } from '@sdk'
import type { ProjectState } from './logic'
import { DECK, type Laid } from './site'

/** `plank`: the item a cell of planks gives. `lifted`: a cell was taken up. */
export function setupLift(api: PluginApi, cfg: { plank: string }, states: () => Iterable<ProjectState>, lifted: () => void): void {
  /** The planks of a trail that lie there (the floor of a building is not a trail's). */
  const laidAt = ({ x, y, z }: InteractionContext): Laid | undefined => {
    for (const s of states()) {
      const cell = s.deck?.find((c) => !c.lifted && c.x === x && c.z === z && c.y === y)
      if (cell) return cell
    }
    return undefined
  }
  api.registry('interactions').register({
    id: 'projects:lift',
    tags: ['core:lifts'],
    tool: '#core:diggers',
    block: DECK,
    // after what lies on it and the snow, before the shovel's "can't"
    priority: -1,
    label: 'pr.lift',
    sound: 'core:dig',
    particles: 'core:clods',
    particleColor: 'block',
    when: (ctx) => api.interiors.current === null && !!laidAt(ctx),
    run: (ctx) => {
      const cell = laidAt(ctx)
      if (!cell) return false
      if (api.services.get('items:inventory').add(ctx.actor, cfg.plank, 1, { moved: true }) > 0) {
        api.ui.toast(t('Карманы полны'))
        return false
      }
      cell.lifted = true
      api.world.setBlock(cell.x, cell.y, cell.z, cell.before)
      lifted()
    },
  })
}
