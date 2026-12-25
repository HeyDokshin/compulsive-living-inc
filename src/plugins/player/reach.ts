/**
 * Doing what there is to do with a cell, by whichever key or click it was asked for: a thing to pick up is turned to
 * first, then comes the move, and what it does happens at the move's own moment (the axe lands, the hands are there).
 */
import { z, type Entity, type InteractionButton, type InteractionContext, type InteractionDef, type PluginApi } from '@sdk'

export const ReachConfig = z
  .object({
    /** How fast one turns to a thing before bending for it (radians a second). */
    turnSpeed: z.number().min(1).max(100).default(14).meta({ label: 'turn to a thing (rad/s)', step: 1 }),
    /** Of several things near, one off to the side counts as so much further (blocks a radian): the nearest in front goes first. */
    aside: z.number().min(0).max(5).default(1).meta({ label: 'things aside', step: 0.1 }),
    /** What lies beside is picked up from no further than this (blocks): the hand would never get there. */
    far: z.number().min(1).max(4).default(2).meta({ label: 'furthest thing beside', step: 0.1 }),
  })
  .prefault({})

type Via = 'click' | 'key'

/** `held: null`: whatever is in the hands does not count. */
interface Asked {
  x: number
  z: number
  button: InteractionButton
  via: Via
  held?: null
}

type Move = NonNullable<NonNullable<Entity['biped']>['action']>['name']

interface Doing extends Asked {
  id: string
  move: Move
  /** Seconds from the start of the move till it does what it is for. */
  in: number
  /** The move has begun (before that one is turning). */
  begun: boolean
  /** What one faces while at it. */
  to: { x: number; z: number } | null
}

const NEAR = [-1, 0, 1] as const

/** Is it done to a thing that is bent for, and so turned to? (What is done wherever one is — eating — is not.) */
export const bendsTo = (def: InteractionDef | null | undefined): boolean => def?.anim === 'pickup' && !def.near

/** How far one still has to turn from `rotY` to look at `to` (radians, the short way round). */
function turnTo(from: { x: number; z: number; rotY: number }, to: { x: number; z: number }): number {
  const a = Math.atan2(to.x - from.x, to.z - from.z) - from.rotY
  return Math.atan2(Math.sin(a), Math.cos(a))
}

export class Reach {
  private doing: Doing | null = null

  constructor(
    private readonly api: PluginApi,
    private readonly player: Entity,
    private readonly cfg: z.infer<typeof ReachConfig>,
  ) {}

  /** Turned to a thing, or turning to it, till it is in the hands: the legs wait. */
  get facing(): boolean {
    return !!this.doing?.to
  }

  /** Nothing else can be begun now. */
  get busy(): boolean {
    return !!this.doing || !!this.player.biped?.action
  }

  private context({ x, z, button, via, held }: Asked): InteractionContext {
    const ctx = { ...this.api.interactions.at(this.player, x, z), button, via }
    if (held === null) ctx.held = null
    return ctx
  }

  /** Begin what there is to do with the cell. */
  begin(asked: Asked): void {
    const { api, player } = this
    if (api.ui.modalOpen.value || this.busy || api.control.locked) return
    const ctx = this.context(asked)
    const found = api.interactions.find(ctx)
    const move = found?.anim ?? (ctx.held ? api.registry('items').get(ctx.held)?.held?.anim : undefined) ?? 'swing'
    const wait = found && move !== 'none' && player.view ? (api.render.models.skinned(player.view)?.hit(move) ?? 0) : 0
    const t = player.transform!
    const underfoot = Math.floor(t.x) === asked.x && Math.floor(t.z) === asked.z
    const to = bendsTo(found) && !underfoot ? (ctx.target?.transform ?? { x: asked.x + 0.5, z: asked.z + 0.5 }) : null
    if (found && move !== 'none' && player.biped && (to || wait > 0)) {
      this.doing = { ...asked, id: found.id, move, in: wait, begun: false, to }
      if (!to) this.bend(this.doing)
      return
    }
    if (api.interactions.perform(ctx) && player.biped && move !== 'none') player.biped.action = { name: move, t: 0 }
  }

  /** Pick up the nearest thing there is: in front (the cell `ahead`), underfoot, or right by, those before one first. */
  pickNear(ahead: { x: number; z: number }): void {
    const t = this.player.transform!
    const x = Math.floor(t.x)
    const z = Math.floor(t.z)
    let best = this.lies(ahead.x, ahead.z) ? ahead : this.lies(x, z) ? { x, z } : null
    let least = Infinity
    if (!best)
      for (const dz of NEAR)
        for (const dx of NEAR) {
          const at = this.lies(x + dx, z + dz)
          if (!at) continue
          const far = Math.hypot(at.x - t.x, at.z - t.z)
          if (far > this.cfg.far) continue
          const counts = far + Math.abs(turnTo(t, at)) * this.cfg.aside
          if (counts < least) ((least = counts), (best = { x: x + dx, z: z + dz }))
        }
    if (best) this.begin({ ...best, button: 'primary', via: 'key', held: null })
  }

  /** Where the thing lies that would be picked up from the cell. */
  private lies(x: number, z: number): { x: number; z: number } | null {
    const ctx = this.context({ x, z, button: 'primary', via: 'key', held: null })
    const def = this.api.interactions.find(ctx)
    if (!bendsTo(def) || def?.idle) return null
    return ctx.target?.transform ?? { x: x + 0.5, z: z + 0.5 }
  }

  private bend(p: Doing): void {
    p.begun = true
    this.player.biped!.action = { name: p.move, t: 0 }
  }

  /** Once a tick. */
  update(dt: number): void {
    const p = this.doing
    if (!p) return
    const { api, player } = this
    // called off: another action took over, a window opened, a scene began
    if (!!player.biped?.action !== p.begun || api.ui.modalOpen.value || api.control.locked) return void (this.doing = null)
    if (p.to) {
      const t = player.transform!
      const left = turnTo(t, p.to)
      const most = this.cfg.turnSpeed * dt
      t.rotY += Math.max(-most, Math.min(most, left))
      if (!p.begun) {
        if (Math.abs(left) <= most) this.bend(p)
        return
      }
    }
    if ((p.in -= dt) > 0) return
    this.doing = null
    // the world may have changed meanwhile: only what was meant to happen does
    const ctx = this.context(p)
    if (api.interactions.find(ctx)?.id === p.id) api.interactions.perform(ctx)
  }
}
