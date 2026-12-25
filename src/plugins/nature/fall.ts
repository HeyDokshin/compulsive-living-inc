/**
 * How something falls out of a tree (pure, tested in tests/plugins/nature/fall.test.ts). The thing itself lies where
 * it lands from the start; this is only how far from there it is drawn, so nothing about a fall is saved.
 */

export interface FallRules {
  /** From the branch to the ground (s). */
  seconds: number
  /** How high it hops after landing, as a share of the fall (0: it stays down). */
  bounce: number
  /** How flat it is pressed on landing (0…1 of its height). */
  squash: number
}

/** How far from its place it is drawn, and how far it has turned over (radians). */
export interface FallPose {
  x: number
  y: number
  z: number
  roll: number
  /** Its size against what it is lying there (a fruit on a branch is smaller than one to pick up), and its height against its width. */
  size: number
  tall: number
}

/** How long it quivers after the hop (s), and how much of its way aside and its turn is left for the hop. */
const SETTLE = 0.22
const CARRY = 0.14

const hopTime = (r: FallRules) => 2 * Math.sqrt(r.bounce)

/** Seconds a whole fall takes, the hop included. */
export const fallTime = (r: FallRules): number => r.seconds * (1 + hopTime(r)) + (r.squash > 0 ? SETTLE : 0)

/**
 * The pose `age` seconds after letting go (below 0: still hanging at `from`), written into `out`.
 * `from`: where it hung, seen from where it lands. Returns false once it lies still.
 */
export function fallPose(age: number, from: FallPose, r: FallRules, out: FallPose): boolean {
  const k = Math.max(0, age / r.seconds)
  const hop = hopTime(r)
  const carry = hop > 0 ? CARRY : 0
  if (k < 1) {
    const aside = 1 - k * (1 - carry)
    out.x = from.x * aside
    out.z = from.z * aside
    out.y = Math.max(0, from.y * (1 - k * k))
    out.roll = from.roll * aside
    out.size = from.size + (1 - from.size) * k
    // (drawn out a little by its own speed)
    out.tall = 1 + r.squash * 0.35 * k * k
    return true
  }
  out.x = out.y = out.z = out.roll = 0
  out.size = out.tall = 1
  const u = hop > 0 ? (k - 1) / hop : 1
  if (u < 1) {
    // it rolls the rest of its way as it hops
    const left = carry * (1 - u) * (1 - u)
    out.x = from.x * left
    out.z = from.z * left
    out.roll = from.roll * left
    out.y = Math.max(0, from.y) * r.bounce * 4 * u * (1 - u)
    out.tall = 1 - r.squash * Math.max(0, 1 - u * 4) + r.squash * 0.3 * Math.sin(Math.PI * u)
    return true
  }
  const rest = r.squash > 0 ? (age - r.seconds * (1 + hop)) / SETTLE : 1
  if (rest >= 1) return false
  out.tall = 1 - r.squash * 0.45 * Math.sin(rest * Math.PI * 2) * (1 - rest)
  return true
}
