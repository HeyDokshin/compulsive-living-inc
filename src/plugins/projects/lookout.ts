/** The star lookout: one looks up through the telescope, which rises and seeks along the sky meanwhile. */
import { t, type Entity, type PluginApi } from '@sdk'
import { swing, type Swing } from '@shared/swing'
import type { ProjectsConfig } from './config'

const RAD = Math.PI / 180
/** It is heavy: how briskly it follows (times a second), and it stops without a shake. */
const BEATS = 0.35

export function setupLookout(api: PluginApi, cfg: ProjectsConfig, props: Iterable<Entity>) {
  let view: { tilt: number; x: number; z: number } | undefined
  let since = 0
  const rise: Swing = { x: 0, v: 0 }
  const seek: Swing = { x: 0, v: 0 }
  const leave = () => {
    if (view) api.render.camera.tilt = view.tilt
    view = undefined
  }
  api.events.on('interior:changed', leave)
  api.events.on('session:started', leave)
  api.systems.add({
    id: 'leave-lookout',
    phase: 'update',
    run: () => {
      if (!view) return
      const pos = api.entities.player()?.transform
      if (!pos || Math.hypot(pos.x - view.x, pos.z - view.z) > 1) leave()
    },
  })
  api.systems.add({
    id: 'telescope',
    phase: 'frame',
    run: ({ dt }) => {
      since = view ? since + dt : 0
      const up = view ? cfg.scopeRise * RAD : 0
      const to = view ? cfg.scopeSeek * RAD * Math.sin((2 * Math.PI * since) / cfg.scopeRound) : 0
      const rose = swing(rise, up, BEATS, 0, dt)
      const sought = swing(seek, to, BEATS, 0, dt)
      if (!rose && !sought) return
      for (const e of props) {
        if (e.projectProp?.part !== 'landmark') continue
        api.render.views.turn(e, 'tube', 0, 0, rise.x)
        api.render.views.turn(e, 'fork', 0, seek.x)
      }
    },
  })
  return {
    get observing() {
      return !!view
    },
    /** Look up, if there is anything to see there now; or leave off. */
    look(actor: Entity) {
      if (view) return leave()
      const status = api.services.find('sky:observation')?.()
      api.ui.toast(t(`pr.sky.${status}`))
      const pos = actor.transform
      if (!pos || status === 'day' || status === 'clouds') return
      const camera = api.render.camera
      view = { tilt: camera.tilt, x: pos.x, z: pos.z }
      camera.tiltBy(90)
    },
  }
}
