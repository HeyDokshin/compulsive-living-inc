/** The cast on their feet: members of a scene walking, turning to each other and making gestures. */
import type { PluginApi, z } from '@sdk'
import { GLADLY } from '@shared/gladly'
import { stroll } from '@shared/stroll'
import type { Config } from './config'
import type { Obj, Target } from './types'

type Point = { x: number; z: number }

export const isObj = (t: Target): t is Obj => (t as Obj).isObject3D === true
export const posOf = (t: Target): Point | null => {
  if (isObj(t)) return { x: t.position.x, z: t.position.z }
  return t.transform ? { x: t.transform.x, z: t.transform.z } : null
}

export function setupCast(api: PluginApi, cfg: z.infer<typeof Config>) {
  const walkers = new Map<Target, { path: Point[]; speed: number; v: number; at: Point & { rotY: number } }>()
  const pace = { speed: 0, gather: 0, turn: 0, corner: 0, arrive: 0 }
  const step = (dt: number) => {
    pace.gather = cfg.gather
    pace.turn = cfg.turnRate
    pace.arrive = cfg.arrive
    for (const [t, w] of walkers) {
      const at = isObj(t) ? w.at : t.transform
      if (!at) {
        walkers.delete(t)
        continue
      }
      if (isObj(t)) ((at.x = t.position.x), (at.z = t.position.z), (at.rotY = t.rotation.y))
      pace.speed = w.speed
      w.v = stroll(at, w.path, w.v, pace, dt)
      if (isObj(t)) {
        t.position.x = at.x
        t.position.z = at.z
        t.rotation.y = at.rotY
      } else {
        const tr = t.transform!
        tr.y += (api.walk.floorAt(tr.x, tr.z) - tr.y) * Math.min(1, dt * cfg.stepRate)
        if (t.biped) t.biped.speed = w.path.length ? w.v / cfg.bipedPace : 0
        // (nobody eases them up the last step any more)
        if (!w.path.length) tr.y = api.walk.floorAt(tr.x, tr.z)
      }
      if (!w.path.length) walkers.delete(t)
    }
  }

  return {
    /** A frame of everybody's way. */
    step,
    walk(who: Target, to: Point, speed: number): void {
      // (a path of one cell, its middle where they go)
      walkers.set(who, { path: [{ x: to.x - 0.5, z: to.z - 0.5 }], speed, v: 0, at: { x: 0, z: 0, rotY: 0 } })
    },
    walks: (who: Target) => walkers.has(who),
    stop: (who: Target) => void walkers.delete(who),
    face(who: Target, at: Point): void {
      const p = posOf(who)
      if (!p) return
      const rot = Math.atan2(at.x - p.x, at.z - p.z)
      if (isObj(who)) who.rotation.y = rot
      else if (who.transform) who.transform.rotY = rot
    },
    act(who: Target, anim: string): void {
      if (!isObj(who)) {
        if (who.biped) who.biped.action = { name: anim as never, t: 0 }
        return
      }
      const clips = api.render.models.skinned(who)
      clips?.once(anim)
      if (GLADLY.has(anim)) clips?.glad(1)
    },
  }
}
export type SceneCast = ReturnType<typeof setupCast>
