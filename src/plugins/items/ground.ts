/** Things lying about: how they lie, breathe and glint, how they come flying to where they lie, and into whose hands they go. */
import { z, type Entity, type EntityOf, type Finish, type PluginApi } from '@sdk'
import { tossPose, type TossPose, type TossRules } from '@shared/toss'

export const TossConfig = z
  .object({
    /** In the air (s), how high it is thrown (blocks), how high it hops (share of the height), how flat it lands (share of its height), how far it turns over (rad). */
    seconds: z.number().min(0.05).max(2).default(0.36).meta({ step: 0.02 }),
    arc: z.number().min(0).max(3).default(0.2).meta({ step: 0.05 }),
    bounce: z.number().min(0).max(0.6).default(0.16).meta({ step: 0.01 }),
    squash: z.number().min(0).max(0.7).default(0.24).meta({ step: 0.02 }),
    roll: z.number().min(0).max(12).default(1.4).meta({ step: 0.1 }),
    /** From how high in the hands it is let go (blocks from the feet). */
    hands: z.number().min(0).max(2).default(0.55).meta({ step: 0.05 }),
    /** …and how far before the body (blocks). */
    before: z.number().min(0).max(1).default(0.4).meta({ step: 0.05 }),
  })
  .prefault({})

export interface TossOptions extends Partial<TossRules> {
  /** Waits this long first (s). */
  delay?: number
  roll?: number
  /** It touched the ground. */
  land?: () => void
}

interface Flight {
  age: number
  from: { x: number; y: number; z: number; roll: number }
  rules: TossRules
  land?: () => void
}

interface GroundLook {
  glintEvery: number
  toss: z.infer<typeof TossConfig>
}

export function setupGround(api: PluginApi, cfg: GroundLook, shownModel: (id: string) => string | undefined) {
  const items = api.registry('items')
  const drops = api.entities.query('item', 'view')
  const flights = new Map<Entity, Flight>()
  const pose: TossPose = { x: 0, y: 0, z: 0, roll: 0, tall: 1, size: 1 }

  // Tall things (tools) lie down on the ground instead of standing like posts.
  const laid = new WeakSet<object>()
  const layDown = (e: Entity) => {
    laid.add(e.view!)
    const def = items.get(e.item!.id)
    if (!def?.model || def.ground?.lie === false || def.ground?.parcel) return
    const view = e.view!
    void api.render.models.info(def.model).then((info) => {
      const inner = view.children[0]
      if (!info || !inner) return
      const [sx, sy, sz] = info.size
      const tall = sy >= 1.6 * Math.max(sx, sz)
      if (!(def.ground?.lie ?? tall)) return
      // rotate about the bottom center: height runs along x, width becomes thickness
      inner.rotation.z = Math.PI / 2
      inner.position.set((sy / 2) * info.scale, (sx / 2) * info.scale, 0)
    })
  }

  let time = 0
  let glintIn = 1
  api.systems.add({
    id: 'groundBob',
    phase: 'render',
    run: ({ dt }) => {
      time += dt
      glintIn -= dt
      const glintNow = glintIn <= 0
      if (glintNow) glintIn = cfg.glintEvery * (0.6 + Math.random() * 0.8)
      // One pass: bob every drop; pick a random nearby one for the glint (reservoir sampling).
      const c = api.render.camera.target
      let pick: EntityOf<typeof drops> | undefined
      let seen = 0
      for (const e of drops) {
        if (!laid.has(e.view)) layDown(e)
        if (flights.has(e)) continue
        const s = 1 + Math.sin(time * 3 + (e.uid ?? 0)) * 0.04
        e.view.scale.set(s, 1 / s, s)
        if (glintNow && Math.hypot(e.transform!.x - c.x, e.transform!.z - c.z) < 14 && Math.random() * ++seen < 1) pick = e
      }
      if (pick) api.fx.burst('core:glint', { x: pick.transform!.x, y: pick.transform!.y + 0.35, z: pick.transform!.z })

      for (const [e, f] of flights) {
        const was = f.age
        f.age += dt
        const here = api.entities.has(e) // (picked up on its way)
        if (here && was < f.rules.seconds && f.age >= f.rules.seconds) f.land?.()
        if (here && tossPose(f.age, f.from, f.rules, pose)) {
          api.render.views.offset(e, pose.x, pose.y, pose.z, pose.roll, pose.tall, pose.size)
          continue
        }
        flights.delete(e)
        api.render.views.offset(e, null)
      }
    },
  })
  const settle = () => {
    for (const e of flights.keys()) api.render.views.offset(e, null)
    flights.clear()
  }
  api.onDispose(settle)
  api.events.on('interior:changed', settle)

  return {
    /** It lies where it is already; its picture comes there from `from` (a point of the world) and lands. */
    toss(e: Entity, from: { x: number; y: number; z: number }, opts: TossOptions = {}): void {
      const t = e.transform
      if (!t) return
      const c = cfg.toss
      const roll = opts.roll ?? c.roll
      const f: Flight = {
        age: -(opts.delay ?? 0),
        // (which way it turns over: by where it comes down)
        from: { x: from.x - t.x, y: from.y - t.y, z: from.z - t.z, roll: Math.floor(t.x + t.z) % 2 ? -roll : roll },
        rules: {
          seconds: opts.seconds ?? c.seconds,
          arc: opts.arc ?? c.arc,
          bounce: opts.bounce ?? c.bounce,
          squash: opts.squash ?? c.squash,
          size: opts.size,
        },
        land: opts.land,
      }
      flights.set(e, f)
      tossPose(f.age, f.from, f.rules, pose)
      api.render.views.offset(e, pose.x, pose.y, pose.z, pose.roll, pose.tall, pose.size)
    },
    /** Out of the hands onto the ground. */
    fromHands(e: Entity, actor: Entity): void {
      const t = actor.transform
      if (t) this.toss(e, { x: t.x + Math.sin(t.rotY) * cfg.toss.before, y: t.y + cfg.toss.hands, z: t.z + Math.cos(t.rotY) * cfg.toss.before })
    },
    /** A picked thing that did not lie there as an item (a flower, a fruit off its bed): its picture goes from `from` into the hands. */
    lift(actor: Entity, id: string, from: { x: number; y: number; z: number; rotY?: number }, finish?: Finish): void {
      const ref = shownModel(id)
      if (!ref || !actor.view) return
      const look = { shape: 'voxel', ref, palette: items.get(id)?.palette, finish, size: [1, 1, 1], color: '#ccc', anchor: 'bottom', instanced: true } as const
      const prop = api.render.views.prop({ ...look, size: [...look.size] })
      prop.x = from.x
      prop.y = from.y + api.render.ground.lift(from.x, from.z)
      prop.z = from.z
      prop.rotY = from.rotY ?? 0
      api.render.views.handTo(prop, actor)
    },
  }
}
