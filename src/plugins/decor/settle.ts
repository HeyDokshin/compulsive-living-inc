/** Furniture set down lands: a short way to the floor, a little give, and it stands. Turned, it hops round. Only its picture moves. */
import { z, type Entity, type PluginApi } from '@sdk'
import { tossPose, type TossPose, type TossRules } from '@shared/toss'

export const SettleConfig = z
  .object({
    /** From how high it is set down, and how high it hops being turned (blocks). */
    drop: z.number().min(0).max(1).default(0.26).meta({ step: 0.02 }),
    hop: z.number().min(0).max(1).default(0.1).meta({ step: 0.02 }),
    seconds: z.number().min(0.05).max(1).default(0.17).meta({ step: 0.01 }),
    bounce: z.number().min(0).max(0.5).default(0.08).meta({ step: 0.01 }),
    /** How far it gives as it lands (share of its height). */
    squash: z.number().min(0).max(0.5).default(0.11).meta({ step: 0.01 }),
  })
  .prefault({})

export function setupSettle(api: PluginApi, cfg: z.infer<typeof SettleConfig>) {
  const landing = new Map<Entity, { age: number; high: number; arc: number }>()
  const from = { x: 0, y: 0, z: 0, roll: 0 }
  const rules: TossRules = { seconds: 0, arc: 0, bounce: 0, squash: 0 }
  const pose: TossPose = { x: 0, y: 0, z: 0, roll: 0, tall: 1, size: 1 }
  const show = (e: Entity, age: number, high: number, arc: number): boolean => {
    from.y = high
    rules.seconds = cfg.seconds
    rules.arc = arc
    rules.bounce = cfg.bounce
    rules.squash = cfg.squash
    const moving = tossPose(age, from, rules, pose)
    api.render.views.offset(e, moving ? 0 : null, pose.y, 0, 0, pose.tall)
    return moving
  }
  api.systems.add({
    id: 'settle',
    phase: 'render',
    run: ({ dt }) => {
      for (const [e, l] of landing) {
        l.age += dt
        if (!api.entities.has(e) || !show(e, l.age, l.high, l.arc)) landing.delete(e)
      }
    },
  })
  const begin = (e: Entity, high: number, arc: number) => {
    landing.set(e, { age: 0, high, arc })
    show(e, 0, high, arc)
  }
  return {
    /** Just set down here. */
    down: (e: Entity) => begin(e, cfg.drop, 0),
    /** Just turned. */
    turned: (e: Entity) => begin(e, 0, cfg.hop),
  }
}
