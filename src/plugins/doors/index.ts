/**
 * Doors and shutters of buildings. Whoever goes in opens the door first (hook `interior:way`: the screen is covered a
 * moment later), and it swings to behind the one who comes out; a neighbour goes in and out by it too (`doors:way`).
 * At night the shutters are over the windows. Which pieces of a building turn, its model says (`cut`, `mesh.shutters`).
 */
import { definePlugin, type Entity } from '@sdk'
import { swing, type Swing } from '@shared/swing'
import { DoorsConfig } from './config'
import { farFrom, shutAt, turnOf, wayOf, type Way } from './way'

declare module '@sdk' {
  interface Services {
    'doors:way': {
      /** Somebody goes in or out by this building's door: it opens, and shuts behind them. How long (s) till it is open; 0: no door, or nobody sees it. */
      pass(building: Entity): number
    }
  }
}

/** The piece of a building that is all of its shutters, and how far they go to be shut. */
const SHUTTERS = 'shutters'
const SHUT = Math.PI

interface Building {
  way: Way | null
  shutters: boolean
}
interface Moving {
  door: Swing
  /** Seconds the door is still held open (Infinity: till somebody lets it go). */
  held: number
  shutters: Swing
  /** Some piece of it stands turned: it is drawn whole again once all are shut and still. */
  turned: boolean
}

export default definePlugin({
  id: 'doors',
  version: '0.1.0',
  description: 'Doors of buildings swing open for who goes in and out; shutters are shut for the night',

  setup(api) {
    const cfg = api.config.define(DoorsConfig)
    const models = api.registry('models')
    /** What of each model turns (null: nothing). */
    const known = new Map<string, Building | null>()
    const things = api.entities.query('model', 'transform')
    const buildings = new Map<Entity, Moving>()
    let look = 0
    /** The island has just been entered: all is as the hour has it, nothing swings. */
    let fresh = true
    /** Whose door the player went in by, and the way to give the controls back. */
    let gone: Entity | null = null
    let letGo: (() => void) | null = null

    const buildingOf = (e: Entity): Building | null => {
      const ref = e.model?.shape === 'voxel' ? e.model.ref : undefined
      if (!ref) return null
      let b = known.get(ref)
      if (b === undefined) {
        const def = models.get(ref)
        const way = wayOf(def?.cut, def?.scale ?? 1)
        const shutters = !!def?.mesh?.shutters
        known.set(ref, (b = way || shutters ? { way, shutters } : null))
      }
      return b
    }
    const find = () => {
      look = cfg.every
      for (const e of buildings.keys()) if (!api.entities.has(e)) buildings.delete(e)
      for (const e of things)
        if (!buildings.has(e) && buildingOf(e)) buildings.set(e, { door: { x: 0, v: 0 }, held: 0, shutters: { x: NaN, v: 0 }, turned: false })
    }
    /** The building whose door somebody at (x, z) is at. */
    const near = (x: number, z: number): Entity | null => {
      find()
      let best: Entity | null = null
      let least = cfg.reach
      for (const e of buildings.keys()) {
        const way = buildingOf(e)?.way
        const far = way && e.transform ? farFrom(way, e.transform, x, z) : Infinity
        if (far < least) {
          least = far
          best = e
        }
      }
      return best
    }
    const show = (e: Entity, m: Moving, way: Way, k: number) => {
      m.turned = true
      for (const { part, open } of way.leaves) api.render.views.turn(e, part, open[0] * k, open[1] * k, open[2] * k)
    }

    api.hooks.tap('interior:way', (wait, { actor, to }) => {
      if (to === null || api.interiors.current !== null || !actor.transform) return wait
      gone = near(actor.transform.x, actor.transform.z)
      const m = gone && buildings.get(gone)
      if (!m) return wait
      m.held = Infinity
      letGo?.()
      letGo = api.control.hold('doors:way', { controls: true })
      api.audio.play('doors:open', { at: actor.transform })
      return Math.max(wait, cfg.before)
    })
    api.events.on('interior:changed', ({ id }) => {
      letGo?.()
      letGo = null
      if (id !== null) return
      // out by the door one went in by (an island loaded in a room: by the one that is there)
      const pl = api.entities.player()
      const e = gone && api.entities.has(gone) ? gone : pl ? near(pl.transform.x, pl.transform.z) : null
      gone = null
      const m = e && buildings.get(e)
      const way = e && buildingOf(e)?.way
      if (!m || !way) return
      m.door.x = 1
      m.door.v = 0
      m.held = cfg.after
      show(e, m, way, 1)
    })
    api.events.on('session:started', () => {
      fresh = true
      look = 0
    })
    api.events.on('content:loaded', () => known.clear())
    api.services.provide('doors:way', {
      pass(building) {
        const m = buildings.get(building)
        const at = building.transform
        if (!m || !at || !buildingOf(building)?.way || !api.render.inView(at.x, at.y + 1, at.z, 3)) return 0
        if (m.held <= 0) api.audio.play('doors:open', { at })
        m.held = Math.max(m.held, cfg.before + cfg.after)
        return cfg.before
      },
    })

    api.systems.add({
      id: 'swing',
      phase: 'frame',
      run: ({ dt }) => {
        // (the way in came to nothing: nobody is held at the door)
        if (letGo && !api.interiors.changing) {
          letGo()
          letGo = null
          if (gone && buildings.has(gone)) buildings.get(gone)!.held = 0
        }
        if ((look -= dt) <= 0) find()
        // (nobody sees the island from a room; the hour it is outside is caught up with at the door)
        if (api.interiors.current !== null) {
          fresh = true
          return
        }
        const hour = api.time.hour
        for (const [e, m] of buildings) {
          const b = buildingOf(e)
          const at = e.transform
          if (!b || !at) continue
          if (b.way) {
            if (m.held > 0) m.held -= dt
            const shut = m.door.x > 0
            if (swing(m.door, m.held > 0 ? 1 : 0, cfg.beats, cfg.rings, dt)) {
              // (wood on wood: it stops where it shuts)
              if (m.door.x <= 0 && m.held <= 0) {
                m.door.x = m.door.v = 0
                if (shut) api.audio.play('doors:shut', { at })
              }
              show(e, m, b.way, m.door.x)
            }
          }
          if (b.shutters) {
            const to = shutAt(hour, cfg.shutters, turnOf(at.x, at.z)) ? SHUT : 0
            const was = m.shutters.x
            if (fresh || Number.isNaN(was)) {
              m.shutters.x = to
              m.shutters.v = 0
            } else swing(m.shutters, to, cfg.shutters.beats, cfg.shutters.rings, dt)
            // (against the wall, and on the window's frame, they stop)
            m.shutters.x = Math.min(SHUT, Math.max(0, m.shutters.x))
            if (m.shutters.x !== was && (m.turned || m.shutters.x > 0)) {
              m.turned = true
              api.render.views.turn(e, SHUTTERS, 0, m.shutters.x)
            }
          }
          if (m.turned && m.door.x === 0 && m.door.v === 0 && m.held <= 0 && !(m.shutters.x > 0)) {
            m.turned = false
            api.render.views.turn(e, null)
          }
        }
        fresh = false
      },
    })
    api.onDispose(() => letGo?.())
  },
})
