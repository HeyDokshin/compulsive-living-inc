/** The way up (or down) a ladder: where one is at each moment. Pure, tested in tests/plugins/ladder/ladder.test.ts. */

export interface Pose {
  x: number
  y: number
  z: number
}

/** The ledge: from the low cell (its middle, the height one stands at) towards the high one. */
export interface Ledge {
  x: number
  z: number
  /** The way to the high cell: one of the four directions. */
  dx: number
  dz: number
  low: number
  high: number
}

/** How far from the wall one climbs (blocks). */
const OFF_WALL = 0.24
/** Shares of the time spent getting to the ladder and off it. */
const ON = 0.18
const OFF = 0.2

const ease = (t: number) => t * t * (3 - 2 * t)

/**
 * Where one is at `k` (0…1) of the climb, from wherever one stood (`from`) to the middle of the other
 * cell: to the foot of the ladder, up along it, over the edge — or all of that backwards.
 */
export function climbAt(l: Ledge, up: boolean, from: Pose, k: number, out: Pose): Pose {
  const wall = 0.5 - OFF_WALL
  const lx = l.x + l.dx * wall
  const lz = l.z + l.dz * wall
  const y0 = up ? l.low : l.high
  const y1 = up ? l.high : l.low
  const endX = up ? l.x + l.dx : l.x
  const endZ = up ? l.z + l.dz : l.z
  if (k < ON) {
    const t = ease(Math.max(0, k) / ON)
    out.x = from.x + (lx - from.x) * t
    out.z = from.z + (lz - from.z) * t
    out.y = from.y + (y0 - from.y) * t
  } else if (k < 1 - OFF) {
    out.x = lx
    out.z = lz
    out.y = y0 + ((y1 - y0) * (k - ON)) / (1 - ON - OFF)
  } else {
    const t = ease((Math.min(1, k) - (1 - OFF)) / OFF)
    out.x = lx + (endX - lx) * t
    out.z = lz + (endZ - lz) * t
    out.y = y1
  }
  return out
}
