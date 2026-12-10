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

/** A foot over one loop of a walk: how high it is and how far forward, per sample (evenly spaced). */
export interface FootPath {
  y: ArrayLike<number>
  z: ArrayLike<number>
}

/**
 * How far one loop of a walk (lasting `seconds`) carries its character, in the units of `feet`: a foot
 * on the ground slides back under the body exactly as fast as the body should go forward. 0 if the
 * feet never do.
 */
export function strideOf(feet: readonly FootPath[], seconds: number): number {
  const speeds: number[] = []
  for (const { y, z } of feet) {
    const n = y.length
    if (n < 3) continue
    let low = Infinity
    let high = -Infinity
    for (let i = 0; i < n; i++) {
      low = Math.min(low, y[i]!)
      high = Math.max(high, y[i]!)
    }
    const ground = low + (high - low) * 0.15
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n
      if (y[i]! > ground || y[j]! > ground) continue
      const back = ((z[i]! - z[j]!) * n) / seconds
      if (back > 0) speeds.push(back)
    }
  }
  if (!speeds.length) return 0
  speeds.sort((a, b) => a - b)
  return speeds[speeds.length >> 1]! * seconds
}

/**
 * Steps (loops of the walk) a second for someone going `speed` blocks a second, `stride` blocks a
 * loop: the feet stand still on the ground. `most` keeps the legs from a blur.
 */
export function cadence(speed: number, stride: number, most: number): number {
  return stride > 0 ? Math.min(most, speed / stride) : 0
}
