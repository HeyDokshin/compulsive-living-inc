/**
 * An insect that stays where it is put: on an islet's stone, on a flower or a trunk in a museum, under a glass. It looks
 * about, turns on the spot foot by foot (and walks, if it is shown a little farther on each frame), feels with its feelers, opens and shuts its wings (the posture itself is `insectBody.ts`).
 */
import type { InsectDef } from '../engine/models/insect'
import type { RigDef } from '../engine/models/defs'
import { InsectBody, type InsectObject, type Trunk } from './insectBody'
import type { Footing, Steps } from './insectLegs'
import { newInsectPose } from './insectPose'

/** It turns to another side every so many seconds, no further than this either way (rad), this fast (rad/s). */
const TURNS = { every: 5.5, wide: 1.1, rate: 1.4 } as const
const STEPS: Steps = { stride: 0.7, down: 0.6, high: 0.3, settle: 2.5 }
/** Wings: half open, up over the back, how fast between (rad, rad/s). */
const WINGS = { open: 0.35, shut: 1.25, rate: 0.7 } as const
const LOOKS = { wide: 0.25, rate: 0.9 } as const
const BREATH = { deep: 0.03, rate: 2.2 } as const

export class SittingInsect {
  /** Null until its model is there. */
  body: InsectBody | null = null
  readonly pose = newInsectPose()
  wander = 1
  private readonly on: Footing & { y: number }
  /** What it stands on ends there (a flower's rim): no foot is put past it. */
  private readonly rim = { a: 0, b: 0, r: 0 }

  /** `size`: blocks to a unit of its model; `flutters`: a butterfly, its wings open and shut; `t`: how far into its ways it begins (s). */
  constructor(
    readonly object: InsectObject,
    private readonly def: InsectDef,
    private readonly rig: Pick<RigDef, 'parts' | 'scale'>,
    /** The way it looks when it is at ease; whoever walks it about turns this along, and `wander` (how much it turns by itself, a share) down. */
    public facing: number,
    size: number,
    private readonly flutters: boolean,
    t = 0,
  ) {
    const on = { curve: 0, y: 0, height: () => on.y }
    this.on = on
    this.pose.size = size
    this.pose.heading = facing
    this.pose.t = t
  }

  /** A frame of it, standing at (x, y, z); `wide`: on something small, this far across from its middle there (a flower's head). */
  show(dt: number, x: number, y: number, z: number, wide = 0): void {
    this.on.curve = 0
    this.on.y = y
    this.rim.a = x
    this.rim.b = z
    this.rim.r = wide
    this.on.edge = wide > 0 ? this.rim : undefined
    this.stir(dt, x, z, null)
  }

  /** A frame of it on the bark of a trunk this thick (its radius), `round` it (radians from +z to +x) and at the height `y`; its heading is counted from straight up. */
  climb(dt: number, trunk: Trunk, thick: number, round: number, y: number): void {
    this.on.curve = 1 / thick
    this.on.y = 0
    this.on.edge = undefined
    this.stir(dt, -round * thick, y, trunk)
  }

  private stir(dt: number, a: number, b: number, trunk: Trunk | null): void {
    const p = this.pose
    if (!this.body) {
      if (!InsectBody.ready(this.object, this.def)) return
      this.body = new InsectBody(this.object, this.def, this.rig)
    }
    p.t += dt
    p.a = a
    p.b = b
    const to = this.facing + this.wander * TURNS.wide * Math.sin(Math.floor(p.t / TURNS.every) * 2.4)
    // (gently at the end)
    const left = Math.atan2(Math.sin(to - p.heading), Math.cos(to - p.heading))
    p.heading += Math.sign(left) * Math.min(Math.abs(left), TURNS.rate * Math.min(1, Math.abs(left) * 4) * dt)
    p.look = LOOKS.wide * Math.sin(p.t * LOOKS.rate)
    p.low = -BREATH.deep * Math.sin(p.t * BREATH.rate)
    p.feel = 0.75
    if (this.flutters) p.wing = WINGS.open + (WINGS.shut - WINGS.open) * (0.5 - 0.5 * Math.cos(p.t * WINGS.rate))
    this.body.show(p, dt, this.on, STEPS, trunk)
  }
}
