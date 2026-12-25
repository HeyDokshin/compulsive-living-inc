/**
 * How a shaken or struck tree sways, and how a felled one comes down (pure, tested in tests/plugins/nature/sway.test.ts).
 * Leans are radians the way (x, z) of the push, in the world; `treeLean` turns them into the tree's own frame.
 */

export interface SwayRules {
  /** How long it sways (s), how fast (rad/s), how far it leans at first (rad). */
  seconds: number
  speed: number
  lean: number
  /** Share of the lean to the side, so that its top goes round and it doesn't swing as on a hinge. */
  cross: number
}

export interface Lean {
  x: number
  z: number
}

/** The lean `age` seconds after a push along (px, pz) (unit length), into `out`. False once it stands still. */
export function swayPose(age: number, px: number, pz: number, r: SwayRules, out: Lean): boolean {
  const k = age / r.seconds
  if (k >= 1) {
    out.x = out.z = 0
    return false
  }
  // it takes the push at once, dies down by itself, and the last of it comes to rest without a jerk
  const left = Math.exp(-2.6 * k) * (1 - k) * (1 - k) * r.lean
  const along = Math.sin(age * r.speed) * left
  const aside = (Math.sin(age * r.speed * 0.83 + 0.9) - Math.sin(0.9) * Math.max(0, 1 - age * 6)) * left * r.cross
  out.x = px * along - pz * aside
  out.z = pz * along + px * aside
  return true
}

export interface FellRules {
  /** From the last blow to the ground (s), how far over it goes (rad), and how it goes away when it lies (s). */
  seconds: number
  over: number
  fade: number
}

export interface FellPose {
  /** How far over it is (rad), and what is left of its size (0…1). */
  lean: number
  size: number
  /** It has just reached the ground, or lies on it. */
  down: boolean
}

/** Share of the fall's angle it springs back by when it hits the ground, and for how long (share of the fall). */
const SPRING = 0.045
const SPRING_TIME = 0.32

/** A felled tree `age` seconds after the last blow, into `out`. False once nothing is left of it. */
export function fellPose(age: number, r: FellRules, out: FellPose): boolean {
  const k = age / r.seconds
  out.size = 1
  out.down = k >= 1
  if (k < 1) {
    // it hesitates, creaks over, and gathers speed: as a pole falls
    out.lean = r.over * (0.06 * Math.sin(Math.min(1, k / 0.3) * Math.PI * 0.5) * (1 - k) + k * k * k * (0.55 + 0.45 * k))
    return true
  }
  const s = (k - 1) / SPRING_TIME
  out.lean = r.over * (1 - (s < 1 ? SPRING * Math.sin(s * Math.PI) * (1 - s * 0.5) : 0))
  const gone = (age - r.seconds * (1 + SPRING_TIME)) / r.fade
  if (gone >= 1) {
    out.size = 0
    return false
  }
  if (gone > 0) out.size = 1 - gone * gone * (3 - 2 * gone)
  return true
}

/** A lean the way (x, z) in the world as the tilt (round x and z) of a tree turned by `rotY`. */
export function treeLean(x: number, z: number, rotY: number, out: Lean): Lean {
  const c = Math.cos(rotY)
  const s = Math.sin(rotY)
  const lx = c * x - s * z
  const lz = s * x + c * z
  out.x = lz
  out.z = -lx
  return out
}
