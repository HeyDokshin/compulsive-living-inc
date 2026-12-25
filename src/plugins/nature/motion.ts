/**
 * What of the trees moves: crowns swaying when shaken or struck, felled trees going over (what comes down off a tree
 * is tossed by the items: items/ground.ts). Only pictures move, and nothing here is saved.
 */
import type { Entity, PluginApi } from '@sdk'
import type { Config } from './config'
import { fellPose, swayPose, treeLean, type FellPose, type Lean } from './sway'

interface Felled {
  image: ReturnType<PluginApi['render']['views']['prop']>
  start: number
  /** The way it goes over (unit length), as it stood, and where the middle of its crown comes down. */
  x: number
  z: number
  crown: { x: number; y: number; z: number }
  colors: string[]
  landed: boolean
}

export function treeMotion(api: PluginApi, cfg: Config) {
  let clock = 0
  // a shaken (or struck) tree sways where it stands — it stays in its batch
  const swaying = new Map<Entity, { start: number; x: number; z: number }>()
  const felled = new Set<Felled>()
  const fell: FellPose = { lean: 0, size: 1, down: false }
  const lean: Lean = { x: 0, z: 0 }
  const tilt: Lean = { x: 0, z: 0 }

  api.systems.add({
    id: 'wobble', // (on an islet too)
    phase: 'render',
    run: ({ dt }) => {
      clock += dt
      for (const [e, s] of swaying) {
        if (api.entities.has(e) && swayPose(clock - s.start, s.x, s.z, cfg.wobble, lean)) {
          treeLean(lean.x, lean.z, e.transform!.rotY, tilt)
          api.render.views.tilt(e, 'canopy', tilt.x, tilt.z)
          continue
        }
        swaying.delete(e)
        api.render.views.tilt(e, null)
      }
      for (const f of felled) {
        const on = fellPose(clock - f.start, cfg.fell.fall, fell)
        treeLean(f.x * fell.lean, f.z * fell.lean, f.image.rotY, tilt)
        f.image.lean.x = tilt.x
        f.image.lean.z = tilt.z
        f.image.size = fell.size
        if (fell.down && !f.landed) {
          f.landed = true
          api.audio.play('nature:tree_down', { at: f.crown })
          api.fx.burst('nature:leaves', f.crown, { color: f.colors[0], amount: 1.6 })
          api.fx.burst('nature:leaves', f.crown, { color: f.colors.at(-1), amount: 0.8 })
          api.fx.burst('nature:tree_dust', f.crown)
        }
        if (on) continue
        f.image.drop()
        felled.delete(f)
      }
    },
  })
  const clear = () => {
    for (const e of swaying.keys()) api.render.views.tilt(e, null)
    swaying.clear()
    for (const f of felled) f.image.drop()
    felled.clear()
  }
  api.events.on('interior:changed', clear)
  api.onDispose(clear)

  /** The way from someone to a tree (unit length): it is pushed that way. */
  const away = (tree: Entity, by?: Entity): Lean => {
    const dx = tree.transform!.x - (by?.transform?.x ?? tree.transform!.x - 1)
    const dz = tree.transform!.z - (by?.transform?.z ?? tree.transform!.z)
    const d = Math.hypot(dx, dz)
    return d > 1e-3 ? { x: dx / d, z: dz / d } : { x: 1, z: 0 }
  }

  return {
    /** A tree is shaken or struck by someone. */
    sway(e: Entity, by?: Entity): void {
      swaying.set(e, { start: clock, ...away(e, by) })
    },
    /** A tree about to leave the island goes over, away from whoever felled it. Call before it is despawned. */
    fell(e: Entity, by: Entity, crownHeight: number, colors: string[]): void {
      swaying.delete(e)
      const { model, transform: t } = e
      if (!model || !t) return
      const to = away(e, by)
      const x = t.x + to.x * crownHeight * Math.sin(cfg.fell.fall.over)
      const z = t.z + to.z * crownHeight * Math.sin(cfg.fell.fall.over)
      const y = t.y + crownHeight * Math.cos(cfg.fell.fall.over)
      const image = api.render.views.prop(model)
      image.x = t.x
      image.y = t.y + api.render.ground.lift(t.x, t.z)
      image.z = t.z
      image.rotY = t.rotY
      felled.add({ image, start: clock, ...to, crown: { x, y, z }, colors, landed: false })
    },
  }
}
