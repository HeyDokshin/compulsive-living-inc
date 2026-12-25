/** A cut tree comes down: it leans over, slowly at first, falls away from who cut it, gives once on the ground and is gone in a puff of leaves. */
import { z, type Entity, type PluginApi } from '@sdk'

export const TimberConfig = z
  .object({
    /** How long it falls and lies (s), how far over it goes (degrees), how it gives on the ground (degrees). */
    seconds: z.number().min(0.2).max(5).default(1.05).meta({ step: 0.05 }),
    lies: z.number().min(0).max(5).default(0.45).meta({ step: 0.05 }),
    angle: z.number().min(10).max(90).default(82).meta({ step: 1 }),
    give: z.number().min(0).max(20).default(5).meta({ step: 0.5 }),
  })
  .prefault({})

/** Seconds it takes to be gone at the end. */
const GONE = 0.3

/** How far over it leans `age` seconds after the last blow (pure, degrees): from rest, faster and faster, then once up again a little. */
export function lean(age: number, cfg: z.infer<typeof TimberConfig>): number {
  const k = Math.max(0, age / cfg.seconds)
  if (k < 1) return cfg.angle * k ** 2.6
  const since = age - cfg.seconds
  return cfg.angle - cfg.give * Math.abs(Math.sin(since * 11)) * Math.exp(-since * 7)
}

interface Falling {
  tree: ReturnType<PluginApi['render']['views']['prop']>
  /** Which way it falls, seen from the tree as it is turned. */
  dx: number
  dz: number
  age: number
  landed: boolean
  land: () => void
}

export function setupFelling(api: PluginApi, cfg: z.infer<typeof TimberConfig>) {
  const list: Falling[] = []
  api.systems.add({
    id: 'felling',
    phase: 'render',
    run: ({ dt }) => {
      for (let i = list.length - 1; i >= 0; i--) {
        const f = list[i]!
        f.age += dt
        const over = (lean(f.age, cfg) * Math.PI) / 180
        f.tree.lean.z = -Math.asin(f.dx * Math.sin(over))
        f.tree.lean.x = Math.atan2(f.dz * Math.sin(over), Math.cos(over))
        if (!f.landed && f.age >= cfg.seconds) {
          f.landed = true
          f.land()
        }
        const left = (cfg.seconds + cfg.lies + GONE - f.age) / GONE
        f.tree.size = Math.min(1, Math.max(0.001, left))
        if (left > 0) continue
        f.tree.drop()
        list.splice(i, 1)
      }
    },
  })
  const clear = () => {
    for (const f of list) f.tree.drop()
    list.length = 0
  }
  api.events.on('interior:changed', clear)
  api.onDispose(clear)
  /** Show `tree` (as it stands now) coming down away from `by`; `land` when its crown touches the ground, given where that is. */
  return (tree: Entity, by: Entity, reach: number, land: (at: { x: number; y: number; z: number }) => void): void => {
    const { model, transform: t } = tree
    if (!t || !model?.instanced) return
    const from = by.transform ?? t
    const far = Math.hypot(t.x - from.x, t.z - from.z)
    const dx = far > 0.01 ? (t.x - from.x) / far : 1
    const dz = far > 0.01 ? (t.z - from.z) / far : 0
    const c = Math.cos(t.rotY)
    const s = Math.sin(t.rotY)
    const prop = api.render.views.prop(model)
    prop.x = t.x
    prop.y = t.y + api.render.ground.lift(t.x, t.z)
    prop.z = t.z
    prop.rotY = t.rotY
    list.push({
      tree: prop,
      dx: c * dx - s * dz,
      dz: s * dx + c * dz,
      age: 0,
      landed: false,
      land: () => land({ x: t.x + dx * reach, y: t.y, z: t.z + dz * reach }),
    })
  }
}
