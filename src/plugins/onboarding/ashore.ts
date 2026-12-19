/**
 * Getting out of Ося's boat and working her oars (pure, tested in tests/onboarding.test.ts): the newcomer
 * gets up from the seat, walks to the foredeck and steps over onto the pier; an oar lies in its rowlock
 * and points wherever the hand on its grip puts it.
 */

export interface Spot {
  x: number
  y: number
  z: number
}

export interface Disembark {
  /** Where one sits (as put there: lower than standing), then the way on foot: the floor by the seat, the foredeck, the pier. */
  seat: Spot
  way: readonly [Spot, Spot, Spot]
  /** Seconds to get up, walking pace (blocks/s), how high a foot is lifted over a step (blocks). */
  rise: number
  pace: number
  lift: number
}

export interface Step extends Spot {
  /** Walking (the legs go) or standing. */
  walking: boolean
  done: boolean
}

const smooth = (t: number) => t * t * (3 - 2 * t)
const far = (a: Spot, b: Spot) => Math.hypot(b.x - a.x, b.z - a.z)

/** How long getting ashore takes (seconds). */
export function disembarkSeconds(d: Disembark): number {
  const pace = Math.max(0.01, d.pace)
  return d.rise + (far(d.way[0], d.way[1]) + far(d.way[1], d.way[2])) / pace
}

/** Where the newcomer is `t` seconds after the boat touched the pier. Writes into `out`. */
export function disembarkAt(d: Disembark, t: number, out: Step): Step {
  const pace = Math.max(0.01, d.pace)
  out.done = false
  if (t < d.rise) {
    const k = smooth(Math.max(0, t) / d.rise)
    out.x = d.seat.x + (d.way[0].x - d.seat.x) * k
    out.y = d.seat.y + (d.way[0].y - d.seat.y) * k
    out.z = d.seat.z + (d.way[0].z - d.seat.z) * k
    out.walking = false
    return out
  }
  let left = t - d.rise
  for (let i = 0; i < 2; i++) {
    const a = d.way[i]!
    const b = d.way[i + 1]!
    const lasts = far(a, b) / pace
    if (left < lasts) {
      const k = left / lasts
      out.x = a.x + (b.x - a.x) * k
      out.z = a.z + (b.z - a.z) * k
      // a step up or down: over the edge in an arc, most of the height taken early
      out.y = a.y + (b.y - a.y) * smooth(k) + Math.sin(Math.PI * k) * d.lift
      out.walking = true
      return out
    }
    left -= lasts
  }
  const end = d.way[2]
  out.x = end.x
  out.y = end.y
  out.z = end.z
  out.walking = false
  out.done = true
  return out
}

export interface OarAim {
  /** Turn about the boat's up axis and tilt (radians), for an oar lying along the boat's x with its blade outboard. */
  yaw: number
  pitch: number
}

/**
 * An oar on side `side` (1: the boat's +x, −1: −x) in a rowlock at `lock`, its grip in a hand at `hand`
 * (both in the boat's own space): the blade goes the other way from the hand. Writes into `out`.
 */
export function oarAim(lock: Spot, hand: Spot, side: number, out: OarAim): OarAim {
  const dx = lock.x - hand.x
  const dy = lock.y - hand.y
  const dz = lock.z - hand.z
  const len = Math.hypot(dx, dy, dz) || 1
  // (the model of the −x oar is turned round: aim it as if it were the +x one)
  out.yaw = Math.atan2((-side * dz) / len, (side * dx) / len)
  out.pitch = Math.asin(Math.max(-1, Math.min(1, (side * dy) / len)))
  return out
}

/** Where a point `along` the oar from its rowlock is (boat space), for an aim. Writes into `out`. */
export function oarPoint(lock: Spot, aim: OarAim, side: number, along: number, out: Spot): Spot {
  const c = Math.cos(aim.pitch)
  out.x = lock.x + side * Math.cos(aim.yaw) * c * along
  out.y = lock.y + side * Math.sin(aim.pitch) * along
  out.z = lock.z - side * Math.sin(aim.yaw) * c * along
  return out
}
