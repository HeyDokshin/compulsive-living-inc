import type { Entity, Transform } from '../types'
import { turned } from '../models/motion'
import { spring, type Spring } from './spring'

/** How many ticks after it was last seen moving between them a thing still counts as moved every frame. */
const LIVE_TICKS = 2

interface Track {
  /** Where it was when the last tick began. */
  x: number
  y: number
  z: number
  rotY: number
  /** Where the last frame found it, and in which tick. */
  seenX: number
  seenY: number
  seenZ: number
  seenRot: number
  tick: number
  /** The ticks it was last found moved (turned) in with no tick run since the frame before, and those it is taken for moved every frame till. */
  moved: number
  spun: number
  liveTill: number
  spinTill: number
  /** Where it is drawn, in the frame `frame`; `spin`: how fast it turns (rad/s). */
  drawnX: number
  drawnY: number
  drawnZ: number
  yaw: number
  spin: number
  frame: number
}

/**
 * Where things are drawn between two ticks (pure, tested in tests/engine/render/entity-motion.test.ts).
 *
 * What moves by ticks is drawn on its way from the last to the next one. What is moved every frame (a scene
 * walking someone) is already where it should be: mixing it with where the tick found it would make it surge
 * and stall twenty times a second. What is put elsewhere in one go is simply there. Turns are eased in and out,
 * the short way round.
 */
export class EntityMotion {
  private tracks = new WeakMap<Entity, Track>()
  private frame = 0
  private tick = 0
  private alpha = 0
  private dt = 0
  /** Seconds a turn lags behind; 0 turns at once. */
  turnTime = 0
  /** Further than this in one tick (blocks) is a jump, not a way. */
  jump = 2
  private readonly turn: Spring = { x: 0, v: 0 }
  /** What `place` found. */
  x = 0
  y = 0
  z = 0
  yaw = 0

  /** Start of a tick: remember where it is. */
  remember(e: Entity, t: Transform): void {
    const p = this.tracks.get(e) ?? this.track(e, t)
    p.x = t.x
    p.y = t.y
    p.z = t.z
    p.rotY = t.rotY
  }

  /** A new frame is drawn, `alpha` of the way to the next tick. */
  begin(alpha: number, tick: number, dt: number): void {
    this.frame++
    this.alpha = alpha
    this.tick = tick
    this.dt = dt
  }

  /** Where to draw it in this frame: read `x`, `y`, `z` and `yaw` after. Asked again in the same frame it says the same. */
  place(e: Entity, t: Transform): void {
    const p = this.tracks.get(e) ?? this.track(e, t)
    if (p.frame !== this.frame) this.advance(p, t)
    this.x = p.drawnX
    this.y = p.drawnY
    this.z = p.drawnZ
    this.yaw = p.yaw
  }

  private advance(p: Track, t: Transform): void {
    const tick = this.tick
    const still = p.tick === tick
    // moved with no tick in between, and again soon after: it is moved every frame (once is a click)
    if (still && (t.x !== p.seenX || t.y !== p.seenY || t.z !== p.seenZ)) {
      if (tick - p.moved <= 1) p.liveTill = tick + LIVE_TICKS
      p.moved = tick
    }
    if (still && t.rotY !== p.seenRot) {
      if (tick - p.spun <= 1) p.spinTill = tick + LIVE_TICKS
      p.spun = tick
    }
    p.tick = tick
    p.seenX = t.x
    p.seenY = t.y
    p.seenZ = t.z
    p.seenRot = t.rotY

    const dx = t.x - p.x
    const dy = t.y - p.y
    const dz = t.z - p.z
    const jumped = dx * dx + dy * dy + dz * dz > this.jump * this.jump
    const a = jumped || tick <= p.liveTill ? 1 : this.alpha
    p.drawnX = p.x + dx * a
    p.drawnY = p.y + dy * a
    p.drawnZ = p.z + dz * a

    const to = tick <= p.spinTill ? t.rotY : p.rotY + turned(p.rotY, t.rotY) * this.alpha
    // just come into the picture, or put elsewhere: it looks where it looks
    if (jumped || p.frame !== this.frame - 1 || this.turnTime <= 0) {
      p.yaw = jumped ? t.rotY : to
      p.spin = 0
    } else {
      // eased in and out, the short way round
      const turn = this.turn
      turn.x = turned(to, p.yaw)
      turn.v = p.spin
      if (turn.x !== 0 || turn.v !== 0) spring(turn, 0, this.turnTime, this.dt)
      const there = Math.abs(turn.x) < 1e-4 && Math.abs(turn.v) < 1e-3
      // (whoever watches how it turns sees no whole turn when the angle comes round)
      p.yaw += turned(p.yaw, there ? to : to + turn.x)
      p.spin = there ? 0 : turn.v
    }
    p.frame = this.frame
  }

  private track(e: Entity, t: Transform): Track {
    const { x, y, z, rotY } = t
    const p: Track = {
      x,
      y,
      z,
      rotY,
      seenX: x,
      seenY: y,
      seenZ: z,
      seenRot: rotY,
      tick: -1,
      moved: -9,
      spun: -9,
      liveTill: -1,
      spinTill: -1,
      drawnX: x,
      drawnY: y,
      drawnZ: z,
      yaw: rotY,
      spin: 0,
      frame: -9,
    }
    this.tracks.set(e, p)
    return p
  }
}
