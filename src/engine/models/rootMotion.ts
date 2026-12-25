/**
 * Animations made for film walk across the floor (root motion); in the game the entity moves itself,
 * so the root bone keeps its height and bob but stays where the first frame put it. Pure, no three.js.
 */

import { smooth } from './motion'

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

/** This much of the loop a foot takes to put its weight down or take it off. */
const TREAD = 0.04

/**
 * When a foot has the weight on it, per sample of its path over a loop that carries its character `stride` (the units
 * of the path): low, and going back under the body about as fast as the body goes on. 0…1, with soft ends.
 */
export function contactsOf({ y, z }: FootPath, stride: number): Float32Array {
  const n = y.length
  const out = new Float32Array(n)
  if (n < 3 || stride <= 0) return out.fill(1)
  let low = Infinity
  let high = -Infinity
  for (let i = 0; i < n; i++) {
    low = Math.min(low, y[i]!)
    high = Math.max(high, y[i]!)
  }
  const down: boolean[] = []
  for (let i = 0; i < n; i++) {
    const back = ((z[(i + n - 1) % n]! - z[(i + 1) % n]!) * n) / 2
    down.push(y[i]! < low + (high - low) * 0.45 && back > stride * 0.45)
  }
  // the longest stay on the ground is the step; anything else is a foot passing low
  let best = 0
  let from = 0
  for (let i = 0; i < n; i++) {
    let k = 0
    while (k < n && down[(i + k) % n]) k++
    if (k > best) ((best = k), (from = i))
  }
  const soft = Math.max(1, Math.round(TREAD * n))
  for (let k = -soft; k < best + soft; k++) {
    const i = (((from + k) % n) + n) % n
    out[i] = Math.max(out[i]!, smooth(Math.min(k + soft + 0.5, best + soft - k - 0.5) / (2 * soft)))
  }
  return out
}

/** How far a loop carries the character by how the feet go back under it while they bear the weight. */
export function strideUnder(feet: readonly FootPath[], contacts: readonly ArrayLike<number>[]): number {
  let sum = 0
  let all = 0
  feet.forEach(({ z }, f) => {
    const n = z.length
    for (let i = 0; i < n; i++) {
      const share = contacts[f]![i]!
      sum += share * (z[(i + n - 1) % n]! - z[(i + 1) % n]!) * (n / 2)
      all += share
    }
  })
  return all > 0 ? sum / all : 0
}

/** How much higher the body should be for the feet to be at `height` on average while they bear the weight. */
export function riseOf(feet: readonly FootPath[], contacts: readonly ArrayLike<number>[], height: number): number {
  let sum = 0
  let all = 0
  feet.forEach(({ y }, f) => {
    for (let i = 0; i < y.length; i++) {
      const share = loopAt(contacts[f]!, i / y.length)
      sum += share * (height - y[i]!)
      all += share
    }
  })
  return all > 0 ? sum / all : 0
}

/** Both feet's contacts; a foot whose own were not found (it hardly slides back, or never comes low) steps as the other, half a loop later. */
export function evenSteps(left: Float32Array, right: Float32Array): [Float32Array, Float32Array] {
  const sum = (a: Float32Array) => a.reduce((x, y) => x + y, 0)
  const later = (a: Float32Array) => a.map((_, i) => a[(i + (a.length >> 1)) % a.length]!)
  const l = sum(left)
  const r = sum(right)
  return [l < r * 0.6 ? later(right) : left, r < l * 0.6 ? later(left) : right]
}

/** A value of evenly spaced samples of a loop at `at` (0…1). */
export function loopAt(samples: ArrayLike<number>, at: number): number {
  const n = samples.length
  const p = (at - Math.floor(at)) * n
  const i = Math.floor(p) % n
  return samples[i]! + (samples[(i + 1) % n]! - samples[i]!) * (p - Math.floor(p))
}

/**
 * Steps (loops of the walk) a second for someone going `speed` blocks a second, `stride` blocks a
 * loop: the feet stand still on the ground. `most` keeps the legs from a blur.
 */
export function cadence(speed: number, stride: number, most: number): number {
  return stride > 0 ? Math.min(most, speed / stride) : 0
}
