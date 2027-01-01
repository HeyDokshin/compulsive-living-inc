/** What stands about in a hall besides its cases: plants, lamps, benches, the desk with what is on it, and the curator's stool behind it. */
import type { PluginApi } from '@sdk'
import type { HallConfig } from './hallConfig'
import type { LayoutDef } from './hallLook'
import type { HallPlan } from './layout'

type Thing = Parameters<PluginApi['render']['models']['still']>[0][number]

export interface Furniture {
  /** The lamps: brighter after dark; the card on the desk while nobody is at it (`out`). */
  update(out: boolean): void
  dispose(): void
}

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
  if (p.curator) put(l.props.seat, p.curator.x, 0, p.curator.z + cfg.curator.ahead)
  const still = things.length ? api.render.models.still(things) : null
  if (still) root.add(still)
  const { away } = l.props
  const card = desk && away ? api.render.models.voxel(away.model) : null
  if (card && away) {
    card.position.set(origin.x + desk!.x + away.at[0], F + 1 + away.at[1], origin.z + desk!.z + 0.5 + away.at[2])
    card.visible = false
    root.add(card)
  }
  const color = new T.Color(cfg.lamps.color)
  return {
    update(out) {
      if (card) card.visible = out
      if (!api.render.lights.max) return
      const dark = (1 + Math.cos((api.time.sunHour / 24) * Math.PI * 2)) / 2
      for (const a of lamps) api.render.lights.add(a.x, F + 1.6, a.z, color, cfg.lamps.bright * (0.3 + 0.7 * dark), cfg.lamps.reach)
    },
    dispose() {
      ;(still?.userData.dispose as (() => void) | undefined)?.()
      api.render.remove(root)
      root.clear()
    },
  }
}
