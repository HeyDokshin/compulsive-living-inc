/** A chest's lid is up while one looks into it (the piece `lid` of its model, see `cut`). */
import type { Entity, PluginApi, Signal } from '@sdk'
import { swing, type Swing } from '@shared/swing'

export function setupLid(api: PluginApi, cfg: { lidBeats: number; lidRings: number }, open: Signal<Entity | null>): void {
  /** Lids that are up or on their way: 0 shut … 1 open. */
  const lids = new Map<Entity, Swing>()
  const models = api.registry('models')
  api.systems.add({
    id: 'lid',
    phase: 'frame',
    run: ({ dt }) => {
      const box = open.value
      if (box && !lids.has(box)) lids.set(box, { x: 0, v: 0 })
      for (const [e, lid] of lids) {
        const turn = e.model?.ref ? models.get(e.model.ref)?.cut?.lid?.open : undefined
        if (!turn || !api.entities.has(e)) {
          lids.delete(e)
          continue
        }
        if (!swing(lid, e === box ? 1 : 0, cfg.lidBeats, cfg.lidRings, dt)) continue
        // (wood on wood: it stops where it shuts)
        if (e !== box && lid.x <= 0) {
          lids.delete(e)
          api.render.views.turn(e, null)
        } else api.render.views.turn(e, 'lid', turn[0] * lid.x, turn[1] * lid.x, turn[2] * lid.x)
      }
    },
  })
}
