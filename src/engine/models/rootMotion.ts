/**
 * Animations made for film walk across the floor (root motion); in the game the entity moves itself,
 * so the root bone keeps its height and bob but stays where the first frame put it. Pure, no three.js.
 */

/** Pin x and z of a position track (xyz per key) to its first key; y (bob, sitting down) stays. */
export function pinRootMotion(values: ArrayLike<number> & { [i: number]: number }): void {
  if (values.length < 3) return
  const x = values[0]!
  const z = values[2]!
  for (let i = 0; i + 2 < values.length; i += 3) {
    values[i] = x
    values[i + 2] = z
  }
}

/**
 * A root position track (xyz per key) of a character whose hips rest at `from`, for one whose hips rest at
 * `to`: it stands in its own place and bobs or sits down in proportion to its legs.
 */
export function fitRootMotion(values: ArrayLike<number>, from: number, to: readonly [number, number, number]): Float32Array {
  const k = from > 0 ? to[1] / from : 1
  const out = new Float32Array(values.length)
  for (let i = 0; i + 2 < values.length; i += 3) {
    out[i] = to[0]
    out[i + 1] = values[i + 1]! * k
    out[i + 2] = to[2]
  }
  return out
}

/** How fast to play a clip made at `pace` for an entity moving at `speed` (never frozen, never frantic). */
export function clipRate(speed: number, pace: number): number {
  if (pace <= 0) return 1
  return Math.min(2.2, Math.max(0.45, speed / pace))
}
