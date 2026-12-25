/** Small things on the ground slip aside from under the feet of whoever stands or walks there, and back when they are gone. */
import { z, type PluginApi } from '@sdk'

export const AsideConfig = z
  .object({
    /** A thing on the ground lies this far (blocks) from the middle of whoever stands there (0: it stays under their feet). */
    clear: z.number().min(0).max(1).default(0.36).meta({ step: 0.02 }),
    /** Seconds it takes to slip aside and back; only this near the camera's focus (blocks). */
    time: z.number().min(0.01).max(1).default(0.09).meta({ step: 0.01 }),
    reach: z.number().min(1).max(60).default(14).meta({ step: 1 }),
  })
  .prefault({})

/** Where a thing should be drawn, off its own place. */
export interface Aside {
  x: number
  z: number
}

/**
 * How far a thing `dx`, `dz` from the middle of someone standing over it goes, to lie `clear` blocks from them (pure).
 * Right under them it goes the way it is told (`turn`, radians).
 */
export function stepAside(dx: number, dz: number, clear: number, turn: number, out: Aside): Aside {
  const d = Math.hypot(dx, dz)
  const by = Math.max(0, clear - d)
  out.x = (d > 0.02 ? dx / d : Math.sin(turn)) * by
  out.z = (d > 0.02 ? dz / d : Math.cos(turn)) * by
  return out
}

export function setupAside(api: PluginApi, cfg: z.infer<typeof AsideConfig>): void {
  const drops = api.entities.query('item', 'transform', 'view')
  const people = api.entities.query('biped', 'transform')
  const moved = new WeakMap<object, Aside>()
  const want: Aside = { x: 0, z: 0 }
  const one: Aside = { x: 0, z: 0 }
  // after everyone was put in their place for this frame: only the picture moves, the thing lies where it is
  api.render.views.afterPose((dt) => {
    if (cfg.clear <= 0) return
    const c = api.render.camera.target
    const ease = 1 - Math.exp(-dt / cfg.time)
    for (const e of drops) {
      const { x, z } = e.transform
      let m = moved.get(e.view)
      if (!m && (Math.abs(x - c.x) > cfg.reach || Math.abs(z - c.z) > cfg.reach)) continue
      want.x = want.z = 0
      for (const p of people) {
        const dx = x - p.transform.x
        const dz = z - p.transform.z
        if (Math.abs(dx) > cfg.clear || Math.abs(dz) > cfg.clear || Math.abs(e.transform.y - p.transform.y) > 0.6) continue
        stepAside(dx, dz, cfg.clear, e.transform.rotY, one)
        // (between two people: from the nearer one)
        if (one.x * one.x + one.z * one.z > want.x * want.x + want.z * want.z) {
          want.x = one.x
          want.z = one.z
        }
      }
      if (!m) {
        if (!want.x && !want.z) continue
        moved.set(e.view, (m = { x: 0, z: 0 }))
      }
      m.x += (want.x - m.x) * ease
      m.z += (want.z - m.z) * ease
      if (!want.x && !want.z && Math.abs(m.x) + Math.abs(m.z) < 0.002) {
        moved.delete(e.view)
        continue
      }
      e.view.position.x += m.x
      e.view.position.z += m.z
    }
  })
}
