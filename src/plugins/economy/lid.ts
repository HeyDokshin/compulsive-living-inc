/** The sell box's lid is up while one looks into the box. */
import type { PluginApi } from '@sdk'
import { swing, type Swing } from '@shared/swing'

export function setupLid(api: PluginApi, cfg: { lid: number; lidBeats: number; lidRings: number }, window: string): void {
  const lid: Swing = { x: 0, v: 0 }
  const boxes = api.entities.query('sellBox', 'transform')
  api.systems.add({
    id: 'lid',
    phase: 'frame',
    run: ({ dt }) => {
      const open = api.ui.openId.value === window
      if (!swing(lid, open ? cfg.lid : 0, cfg.lidBeats, cfg.lidRings, dt)) return
      // (wood on wood: it stops where it shuts)
      if (lid.x < 0) lid.x = lid.v = 0
      for (const e of boxes) api.render.views.turn(e, 'lid', -lid.x)
    },
  })
}
