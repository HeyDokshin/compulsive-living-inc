/**
 * How something falls out of a tree (pure, tested in tests/plugins/nature/fall.test.ts). The thing itself lies where
 * it lands from the start; this is only how far from there it is drawn, so nothing about a fall is saved.
 */

export interface FallRules {
  /** From the branch to the ground (s). */
  seconds: number
  /** How high it hops after landing, as a share of the fall (0: it stays down). */
  bounce: number
}

/** How far from its place it is drawn, and how far it has turned over (radians). */
export interface FallPose {
  x: number
  y: number
  z: number
  roll: number
}

/** Seconds a whole fall takes, the hop included. */
export const fallTime = (r: FallRules): number => r.seconds * (1 + 2 * Math.sqrt(r.bounce))

/**
 * The pose `age` seconds after letting go (below 0: still hanging at `from`), written into `out`.
 * `from`: where it hung, seen from where it lands. Returns false once it lies still.
 */
export function fallPose(age: number, from: FallPose, r: FallRules, out: FallPose): boolean {
  const k = Math.max(0, age / r.seconds)
  if (k < 1) {
    out.x = from.x * (1 - k)
    out.z = from.z * (1 - k)
    out.y = Math.max(0, from.y * (1 - k * k))
    out.roll = from.roll * (1 - k)
    return true
  }
  out.x = out.y = out.z = out.roll = 0
  const hop = 2 * Math.sqrt(r.bounce)
  const u = hop > 0 ? (k - 1) / hop : 1
  if (u >= 1) return false
  out.y = Math.max(0, from.y) * r.bounce * 4 * u * (1 - u)
  return true
}
