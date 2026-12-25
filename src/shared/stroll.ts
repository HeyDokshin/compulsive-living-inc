/**
 * How someone walks a path of cells (pure, tested in tests/shared/stroll.test.ts): they get going, take the
 * corners in an arc, going where they face, and slow down to stop. Those off the player's hands walk by it.
 */
export interface Stroller {
  x: number
  z: number
  rotY: number
}

export interface StrollRules {
  /** Blocks a second. */
  speed: number
  /** How quickly speed comes and goes (blocks a second, a second). */
  gather: number
  /** How fast they turn (rad/s). */
  turn: number
  /** A cell on the way counts as passed from this far (blocks). */
  corner: number
  /** They slow down over this much of the end of the way (blocks). */
  arrive: number
}

/** This near the end one is there. */
const THERE = 0.06
/** The slowest one goes on the last of the way (share of the speed). */
const SLOWEST = 0.3
/** Facing further off the way than this (its cosine), one turns on the spot first. */
const ASIDE = 0.25

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))

/** Turn towards `want` (radians) by `most` at the most, the short way round. */
export function turnBy(from: number, want: number, most: number): number {
  const d = wrap(want - from)
  return Math.abs(d) <= most ? want : from + Math.sign(d) * most
}

const near = (v: number, to: number, by: number): number => (v < to ? Math.min(to, v + by) : Math.max(to, v - by))

/** Speed left over from walking: a last bit of the way while they stop. Returns the speed after `dt`. */
export function coast(at: Stroller, v: number, r: StrollRules, dt: number): number {
  const left = near(v, 0, r.gather * dt)
  at.x += Math.sin(at.rotY) * left * dt
  at.z += Math.cos(at.rotY) * left * dt
  return left
}

/**
 * A tick of the way along `path` (cells passed are taken off it) at the speed `v`; returns the speed after it.
 * The path is empty once they are there, in the middle of its last cell.
 */
export function stroll(at: Stroller, path: Array<{ x: number; z: number }>, v: number, r: StrollRules, dt: number): number {
  while (path.length > 1 && Math.hypot(path[0]!.x + 0.5 - at.x, path[0]!.z + 0.5 - at.z) < r.corner) path.shift()
  const next = path[0]
  if (!next) return near(v, 0, r.gather * dt)
  const dx = next.x + 0.5 - at.x
  const dz = next.z + 0.5 - at.z
  const dist = Math.hypot(dx, dz)
  const last = path.length === 1
  if (last && dist <= THERE) {
    at.x = next.x + 0.5
    at.z = next.z + 0.5
    path.shift()
    return v
  }
  const want = Math.atan2(dx, dz)
  at.rotY = turnBy(at.rotY, want, r.turn * dt)
  const facing = Math.max(0, (Math.cos(want - at.rotY) - ASIDE) / (1 - ASIDE))
  const pace = r.speed * facing * (last ? Math.min(1, Math.max(SLOWEST, dist / r.arrive)) : 1)
  const now = near(v, pace, r.gather * dt)
  const step = Math.min(dist, now * dt)
  at.x += Math.sin(at.rotY) * step
  at.z += Math.cos(at.rotY) * step
  return now
}
