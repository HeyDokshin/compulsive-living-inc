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

/** A foot this low (a share of how high it goes) may bear the weight; a running one goes back at so much of its mean pace, too. */
const LOW = 0.4
const RUNNING = 0.45
/** A walk has each foot on the ground this much of the loop at least: one or the other always is. */
const WALK_SHARE = 0.48

/** The stay of a foot on the ground: its first sample and how many. */
interface Stay {
  from: number
  long: number
}

/**
 * When a foot has the weight on it, in samples of its path over a loop: low, on its way from the furthest it reaches ahead
 * to the furthest behind. In a walk (`walks`) how fast it goes there says nothing: a clip that lingers over a step stands on
 * that foot all the same. Null: it goes nowhere.
 */
function stayOf({ y, z }: FootPath, walks: boolean): Stay | null {
  const n = y.length
  let ahead = 0
  let behind = 0
  let low = Infinity
  let high = -Infinity
  for (let i = 0; i < n; i++) {
    low = Math.min(low, y[i]!)
    high = Math.max(high, y[i]!)
    if (z[i]! > z[ahead]!) ahead = i
    if (z[i]! < z[behind]!) behind = i
  }
  if (n < 3 || ahead === behind) return null
  const way = (behind - ahead + n) % n
  const pace = (2 * (z[ahead]! - z[behind]!)) / way
  const down = (k: number) => {
    const i = (ahead + k) % n
    return y[i]! < low + (high - low) * LOW && (walks || z[(i + n - 1) % n]! - z[(i + 1) % n]! > pace * RUNNING)
  }
  // the longest stay on the ground is the step; anything else is a foot passing low
  let long = 0
  let from = 0
  for (let i = 0; i < way; i++) {
    let k = 0
    while (i + k < way && down(i + k)) k++
    if (k > long) ((long = k), (from = i))
  }
  const least = walks && long ? Math.min(way, WALK_SHARE * n) : 0
  while (long < least) {
    const before = from > 0 ? y[(ahead + from - 1) % n]! : Infinity
    const after = from + long < way ? y[(ahead + from + long) % n]! : Infinity
    if (before < after) from--
    long++
  }
  return { from: (from + ahead) % n, long }
}

/** A stay of nothing or of far less than the other foot's was not found (it hardly slides back, or never comes low). */
const LOST = 0.6

/**
 * How much of the weight is on the left and the right foot, per sample of their paths over a loop: 0…1, with soft ends. A
 * foot whose own steps were not found steps as the other, half a loop later; in a walk one stands until the other lands.
 */
export function contactsOf(left: FootPath, right: FootPath, walks = false): [Float32Array, Float32Array] {
  const n = left.y.length
  const found = [stayOf(left, walks), stayOf(right, walks)]
  const l = found[0] ?? found[1]
  const r = found[1] ?? found[0]
  if (!l || !r) return [new Float32Array(n).fill(1), new Float32Array(n).fill(1)]
  const later = ({ from, long }: Stay): Stay => ({ from: (from + (n >> 1)) % n, long })
  const stays: [Stay, Stay] = [!found[0] || l.long < r.long * LOST ? later(r) : l, !found[1] || r.long < l.long * LOST ? later(l) : r]
  if (walks)
    for (const [one, other] of [stays, [stays[1], stays[0]]] as const) {
      const till = (other.from - one.from + n) % n
      one.long = Math.max(one.long, till)
    }
  return [softened(stays[0], n), softened(stays[1], n)]
}

function softened({ from, long }: Stay, n: number): Float32Array {
  const out = new Float32Array(n)
  if (!long) return out
  const soft = Math.max(1, Math.round(TREAD * n))
  for (let k = -soft; k < long + soft; k++) {
    const i = (from + k + n) % n
    out[i] = Math.max(out[i]!, smooth(Math.min(k + soft + 0.5, long + soft - k - 0.5) / (2 * soft)))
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
