/** What stands about in a hall besides its cases: plants, lamps, benches, the desk with what is on it, and the curator behind it. */
import type { PluginApi } from '@sdk'
import type { HallConfig } from './hallConfig'
import type { LayoutDef } from './hallLook'
import type { HallPlan } from './layout'

type Obj = InstanceType<PluginApi['render']['three']['Object3D']>
type Thing = Parameters<PluginApi['render']['models']['still']>[0][number]

export interface Furniture {
  curator: Obj | null
  /** She breathes, turns to the player and nods while talking. */
  update(dt: number, talking: boolean): void
  dispose(): void
}

/** How quickly she turns to whoever comes up. */
const TURN = 5

export function furniture(api: PluginApi, cfg: HallConfig, l: LayoutDef, p: HallPlan, origin: { x: number; z: number }): Furniture {
  const T = api.render.three
  const root = api.render.add(new T.Group(), { cull: true })
  const F = cfg.floorY + 1
  const things: Thing[] = []
  const put = (model: string, x: number, y: number, z: number, rotY = 0) => things.push({ model, x: origin.x + x, y: F + y, z: origin.z + z, rotY })
  const lamps: Array<{ x: number; z: number }> = []
  for (const d of p.decor) {
    put(d.kind === 'plant' ? l.props.plant : l.props.lamp, d.x + 0.5, 0, d.z + 0.5, d.kind === 'plant' ? d.x * 2.1 + d.z : 0)
    if (d.kind === 'lamp') lamps.push({ x: origin.x + d.x + 0.5, z: origin.z + d.z + 0.5 })
  }
  for (const b of p.benches) put(l.props.bench, b.x + 0.5, 0, b.z + 0.5, b.rotY)
  const [desk] = p.desks
  if (desk) for (const { model, at } of l.props.desk) put(model, desk.x + at[0], 1 + at[1], desk.z + 0.5 + at[2])
  let curator: Obj | null = null
  if (p.curator) {
    put(l.seat.model, p.curator.x, 0, p.curator.z)
    curator = api.render.models.rig(l.curator)
    curator.position.set(origin.x + p.curator.x, F + l.seat.high, origin.z + p.curator.z)
    curator.scale.setScalar(cfg.curatorScale)
    root.add(curator)
  }
  const still = things.length ? api.render.models.still(things) : null
  if (still) root.add(still)
  const color = new T.Color(cfg.lamps.color)
  let time = 0
  return {
    curator,
    update(dt, talking) {
      time += dt
      if (api.render.lights.max) {
        const dark = (1 + Math.cos((api.time.sunHour / 24) * Math.PI * 2)) / 2
        for (const a of lamps) api.render.lights.add(a.x, F + 1.6, a.z, color, cfg.lamps.bright * (0.3 + 0.7 * dark), cfg.lamps.reach)
      }
      if (!curator) return
      const pl = api.entities.player()
      if (pl) {
        const face = Math.atan2(pl.transform.x - curator.position.x, pl.transform.z - curator.position.z)
        const want = api.services.find('cutscene:talk')?.cheat(face) ?? face
        const d = Math.atan2(Math.sin(want - curator.rotation.y), Math.cos(want - curator.rotation.y))
        curator.rotation.y += d * Math.min(1, dt * TURN)
      }
      const body = curator.getObjectByName('body')
      const head = curator.getObjectByName('head')
      if (body) body.scale.y = 1 + Math.sin(time * 2.2) * 0.025
      if (head) {
        head.rotation.x = talking ? Math.sin(time * 9) * 0.08 + 0.05 : Math.sin(time * 0.7) * 0.03
        head.rotation.z = talking ? 0 : Math.sin(time * 0.5) * 0.08
      }
    },
    dispose() {
      ;(still?.userData.dispose as (() => void) | undefined)?.()
      ;(curator?.userData.dispose as (() => void) | undefined)?.()
      api.render.remove(root)
      root.clear()
    },
  }
}
