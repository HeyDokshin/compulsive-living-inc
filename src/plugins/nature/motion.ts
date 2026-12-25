/**
 * What of the trees moves: crowns swaying when shaken or struck, felled trees going over (what comes down off a tree
 * is tossed by the items: items/ground.ts). Only pictures move, and nothing here is saved.
 */
import type { Entity, PluginApi } from '@sdk'
import type { Config } from './config'
import type { TreeSize } from './size'
import { fellPose, hinged, stumpWidth, swayPose, treeLean, type FellPose, type Lean } from './sway'

interface Felled {
  image: ReturnType<PluginApi['render']['views']['prop']>
  start: number
  /** The way it goes over (unit length), its foot as it stood, the edge of the stump it goes over, and where the middle of its crown comes down. */
  x: number
  z: number
  foot: { x: number; y: number; z: number }
  cut: number
  edge: number
  crown: { x: number; y: number; z: number }
  colors: string[]
  landed: boolean
}

export function treeMotion(api: PluginApi, cfg: Config) {
  let clock = 0
  // a shaken (or struck) tree sways where it stands — it stays in its batch
  const swaying = new Map<Entity, { start: number; x: number; z: number }>()
  const felled = new Set<Felled>()
  const stumps = new Map<Entity, number>()
  const foot = { x: 0, y: 0, z: 0 }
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
        hinged(f.x * f.edge, f.cut, f.z * f.edge, f.image.rotY, tilt, fell.size, foot)
        f.image.x = f.foot.x + foot.x
        f.image.y = f.foot.y + foot.y
        f.image.z = f.foot.z + foot.z
        if (fell.down && !f.landed) {
          f.landed = true
          api.audio.play('nature:tree_down', { at: f.crown })
          api.fx.burst('nature:leaves', f.crown, { color: f.colors[0], amount: cfg.fell.fall.leaves })
          api.fx.burst('nature:leaves', f.crown, { color: f.colors.at(-1), amount: cfg.fell.fall.leavesToo })
          api.fx.burst('nature:tree_dust', f.crown)
        }
        if (on) continue
        f.image.drop()
        felled.delete(f)
      }
      for (const [e, start] of stumps) {
        const wide = stumpWidth(clock - start, cfg.fell.stump)
        if (wide < 1 && api.entities.has(e)) {
          stand(e, wide)
          continue
        }
        stumps.delete(e)
        api.render.views.offset(e, null)
      }
    },
  })
  /** As high as it is, and this share as wide (what is stretched goes thin: `offset`). */
  const stand = (e: Entity, wide: number) => {
    const tall = wide ** (-2 / 3)
    api.render.views.offset(e, 0, 0, 0, 0, tall, 1 / tall)
  }
  const clear = () => {
    for (const e of stumps.keys()) api.render.views.offset(e, null)
    stumps.clear()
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
    fell(e: Entity, by: Entity, size: TreeSize, colors: string[]): void {
      swaying.delete(e)
      const { model, transform: t } = e
      if (!model || !t) return
      const to = away(e, by)
      const { over } = cfg.fell.fall
      const { cut, cutEdge: edge } = size
      const along = edge + (size.crown - cut) * Math.sin(over)
      const crown = { x: t.x + to.x * along, y: t.y + cut + (size.crown - cut) * Math.cos(over), z: t.z + to.z * along }
      const image = api.render.views.prop(model, { above: cut })
      const foot = { x: t.x, y: t.y + api.render.ground.lift(t.x, t.z), z: t.z }
      Object.assign(image, foot, { rotY: t.rotY })
      felled.add({ image, start: clock, ...to, foot, cut, edge, crown, colors, landed: false })
      api.fx.burst('nature:chips', { x: t.x + to.x * -edge, y: foot.y + cut, z: t.z + to.z * -edge }, { amount: cfg.fell.stump.chips })
    },
    /** The stump it leaves comes in as wide as the trunk was, and spreads to its roots while the chips fly. */
    stump(e: Entity): void {
      stumps.set(e, clock)
      stand(e, cfg.fell.stump.from)
    },
  }
}
