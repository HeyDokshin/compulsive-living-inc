/**
 * What of the trees moves: crowns swaying when shaken or struck, felled trees going over, fruit and sticks coming
 * down. Only pictures move: the things themselves are where they belong from the start, and nothing here is saved.
 */
import type { Entity, PluginApi } from '@sdk'
import type { Config } from './config'
import { fallPose, type FallPose } from './fall'
import { fellPose, swayPose, treeLean, type FellPose, type Lean } from './sway'

interface Felled {
  image: ReturnType<PluginApi['render']['views']['afterimage']>
  start: number
  /** The way it goes over (unit length), as it stood, and where the middle of its crown comes down. */
  x: number
  z: number
  rotY: number
  crown: { x: number; y: number; z: number }
  colors: string[]
  landed: boolean
}

export function treeMotion(api: PluginApi, cfg: Config) {
  let clock = 0
  // a shaken (or struck) tree sways where it stands — it stays in its batch
  const swaying = new Map<Entity, { start: number; x: number; z: number }>()
  const falling = new Map<Entity, { start: number; from: FallPose; sound: string; landed: boolean }>()
  const felled = new Set<Felled>()
  const pose: FallPose = { x: 0, y: 0, z: 0, roll: 0, size: 1, tall: 1 }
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
        treeLean(f.x * fell.lean, f.z * fell.lean, f.rotY, tilt)
        f.image.tiltX = tilt.x
        f.image.tiltZ = tilt.z
        f.image.size = fell.size
        if (fell.down && !f.landed) {
          f.landed = true
          api.audio.play('nature:tree_down', { at: f.crown })
          api.fx.burst('nature:leaves', f.crown, { color: f.colors[0], amount: 1.6 })
          api.fx.burst('nature:leaves', f.crown, { color: f.colors.at(-1), amount: 0.8 })
          api.fx.burst('nature:tree_dust', f.crown)
        }
        if (on) continue
        f.image.end()
        felled.delete(f)
      }
      for (const [e, f] of falling) {
        const age = clock - f.start
        const here = api.entities.has(e) // (picked up on its way down)
        if (here && !f.landed && age >= cfg.fall.seconds) {
          f.landed = true
          api.audio.play(f.sound, { at: e.transform! })
        }
        if (here && fallPose(age, f.from, cfg.fall, pose)) {
          api.render.views.offset(e, pose.x, pose.y, pose.z, pose.roll, pose.size, pose.tall)
          continue
        }
        falling.delete(e)
        api.render.views.offset(e, null)
      }
    },
  })
  api.onDispose(() => {
    for (const e of falling.keys()) api.render.views.offset(e, null)
    for (const e of swaying.keys()) api.render.views.tilt(e, null)
    for (const f of felled) f.image.end()
  })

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
      const t = e.transform!
      const to = away(e, by)
      const x = t.x + to.x * crownHeight * Math.sin(cfg.fell.fall.over)
      const z = t.z + to.z * crownHeight * Math.sin(cfg.fell.fall.over)
      const y = t.y + crownHeight * Math.cos(cfg.fell.fall.over)
      felled.add({ image: api.render.views.afterimage(e, 'canopy'), start: clock, ...to, rotY: t.rotY, crown: { x, y, z }, colors, landed: false })
    },
    /** A thing that lies on the ground comes down from `from` (seen from where it lies), `wait` seconds from now. */
    drop(e: Entity, from: FallPose, wait: number, sound: string): void {
      falling.set(e, { start: clock + wait, from, sound, landed: false })
      api.render.views.offset(e, from.x, from.y, from.z, from.roll, from.size, from.tall)
    },
  }
}
