/**
 * Whose shadows are wanted (pure, tested): of things whose shadow can fall into the picture and lies in the square of
 * ground the sun's shadow map covers. Most of what stands round the picture casts elsewhere.
 */
import type { Sight } from './Sight'

interface Point {
  x: number
  y: number
  z: number
}

/** The sun's shadow map: a square, `half` to each side of the line through `at` along the sun's rays. */
export interface ShadowSquare {
  /** The way to the sun, and across it, right and up (unit). */
  sun: Point
  right: Point
  up: Point
  at: Point
  half: number
}

/** A shadow is followed down to this far (blocks) under the foot of the thing: it may stand at the edge of a terrace. */
const FALL = 4
/** …and no further than this along the sun's rays (a sun at the horizon). */
const LONGEST = 40
/** The shadow is looked along in balls at least this large. */
const STEP = 1
/** The square is held this much bigger (blocks): it is where it was a frame ago. */
const SPARE = 1.5

export class CastSight {
  /** Goes up when the answers may differ from before. */
  version = 0
  /** No sun that casts anything: nothing is wanted. */
  private on = false
  private readonly s: ShadowSquare = { sun: { x: 0, y: 1, z: 0 }, right: { x: 1, y: 0, z: 0 }, up: { x: 0, y: 0, z: 1 }, at: { x: 0, y: 0, z: 0 }, half: 0 }
  /** The ground point's way across the square. */
  private r0 = 0
  private u0 = 0

  constructor(private readonly sight: Sight) {}

  aim(on: boolean, square: ShadowSquare): void {
    const { sun, right, up, at, half } = square
    const r0 = at.x * right.x + at.y * right.y + at.z * right.z
    const u0 = at.x * up.x + at.y * up.y + at.z * up.z
    const s = this.s
    const same =
      on === this.on &&
      half === s.half &&
      Math.abs(sun.x - s.sun.x) + Math.abs(sun.y - s.sun.y) + Math.abs(sun.z - s.sun.z) < 0.01 &&
      Math.abs(r0 - this.r0) + Math.abs(u0 - this.u0) < SPARE / 3
    if (same) return
    this.version++
    this.on = on
    copy(sun, s.sun)
    copy(right, s.right)
    copy(up, s.up)
    s.half = half
    this.r0 = r0
    this.u0 = u0
  }

  /** Can the ball at (x, y, z) with radius r put a shadow into the picture? `seen`: it is in the picture itself. */
  casts(x: number, y: number, z: number, r: number, seen: boolean): boolean {
    if (!this.on) return false
    const { sun, right, up, half } = this.s
    const reach = half + r + SPARE
    if (Math.abs(x * right.x + y * right.y + z * right.z - this.r0) > reach || Math.abs(x * up.x + y * up.y + z * up.z - this.u0) > reach) return false
    if (seen) return true
    // all that is in its shadow lies along the sun's rays through it: as far as the ground under it, wherever that is
    const ball = Math.max(r, STEP)
    const far = Math.min(LONGEST, (2 * r + FALL) / Math.max(0.01, sun.y))
    for (let d = 0; d < far + ball; d += ball * 1.5) if (this.sight.seen(x - sun.x * d, y - sun.y * d, z - sun.z * d, ball * 1.25)) return true
    return false
  }
}

function copy(from: Point, to: Point): void {
  to.x = from.x
  to.y = from.y
  to.z = from.z
}
