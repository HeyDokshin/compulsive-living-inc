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
  obj: InstanceType<PluginApi['render']['three']['Object3D']>
  axis: InstanceType<PluginApi['render']['three']['Vector3']>
  turn: InstanceType<PluginApi['render']['three']['Quaternion']>
  scale: number
  age: number
  landed: boolean
  land: () => void
}

export function setupFelling(api: PluginApi, cfg: z.infer<typeof TimberConfig>) {
  const T = api.render.three
  const group = api.render.add(new T.Group())
  const list: Falling[] = []
  const over = new T.Quaternion()
  api.systems.add({
    id: 'felling',
    phase: 'render',
    run: ({ dt }) => {
      for (let i = list.length - 1; i >= 0; i--) {
        const f = list[i]!
        f.age += dt
        over.setFromAxisAngle(f.axis, (lean(f.age, cfg) * Math.PI) / 180)
        f.obj.quaternion.copy(f.turn).premultiply(over)
        if (!f.landed && f.age >= cfg.seconds) {
          f.landed = true
          f.land()
        }
        const left = (cfg.seconds + cfg.lies + GONE - f.age) / GONE
        f.obj.scale.setScalar(f.scale * Math.min(1, Math.max(0.001, left)))
        if (left > 0) continue
        f.obj.removeFromParent()
        list.splice(i, 1)
      }
    },
  })
  api.events.on('interior:changed', () => {
    for (const f of list) f.obj.removeFromParent()
    list.length = 0
  })
  /** Show `tree` (as it stands now) coming down away from `by`; `land` when its crown touches the ground, given where that is. */
  return (tree: Entity, by: Entity, reach: number, land: (at: { x: number; y: number; z: number }) => void): void => {
    const { model, transform: t } = tree
    if (!t || model?.shape !== 'rig' || !model.ref) return
    const from = by.transform ?? t
    const far = Math.hypot(t.x - from.x, t.z - from.z)
    const dx = far > 0.01 ? (t.x - from.x) / far : 1
    const dz = far > 0.01 ? (t.z - from.z) / far : 0
    const obj = api.render.models.rig(model.ref, model)
    obj.position.set(t.x, t.y + api.render.ground.lift(t.x, t.z), t.z)
    obj.rotation.y = t.rotY
    group.add(obj)
    list.push({
      obj,
      axis: new T.Vector3(dz, 0, -dx),
      turn: obj.quaternion.clone(),
      scale: obj.scale.x,
      age: 0,
      landed: false,
      land: () => land({ x: t.x + dx * reach, y: t.y, z: t.z + dz * reach }),
    })
  }
}
