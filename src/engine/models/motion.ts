/** Blending of animations and hand-made moves: pure numbers, no three.js. */

export const smooth = (t: number): number => {
  const k = Math.min(1, Math.max(0, t))
  return k * k * (3 - 2 * k)
}

/** Move `value` towards `target` by at most `step` (a fade that can turn back halfway without a jump). */
export function approach(value: number, target: number, step: number): number {
  return value < target ? Math.min(target, value + step) : Math.max(target, value - step)
}

/** Share of the way to a target covered in `dt` by something that takes about `time` to get there. */
export function follow(time: number, dt: number): number {
  return time > 0 ? 1 - Math.exp(-dt / time) : 1
}

export interface GaitMix {
  idle: number
  walk: number
  run: number
}

/** How much of standing, walking and running is in a biped moving at `speed` (the three add up to 1). Fills `out`. */
export function gaitMix(speed: number, walkPace: number, runPace: number, out: GaitMix): GaitMix {
  const moving = smooth((speed - 0.04) / (walkPace * 0.3))
  const running = smooth((speed - walkPace) / Math.max(0.01, runPace - walkPace))
  out.idle = 1 - moving
  out.run = moving * running
  out.walk = moving - out.run
  return out
}

/**
 * The shake taken out of a track of turns (quaternions, four numbers a key): each key becomes the
 * average of those within about `spread` seconds of it. Files keep turns coarsely (a bone jumps almost a
 * degree from key to key), which on someone standing still reads as a tremor. A `loop` is averaged
 * across its seam, so its last key is its first. Returns new values.
 */
export function steadyTurns(times: ArrayLike<number>, values: ArrayLike<number>, spread: number, loop: boolean): Float32Array {
  const out = Float32Array.from(values)
  const n = times.length
  if (n < 3 || spread <= 0) return out
  const period = times[n - 1]! - times[0]!
  // a loop's last key is its first again
  const count = loop ? n - 1 : n
  const reach = Math.min(count >> 1, Math.ceil((spread * 2.5 * (n - 1)) / period))
  for (let i = 0; i < count; i++) {
    let x = 0
    let y = 0
    let z = 0
    let w = 0
    for (let k = -reach; k <= reach; k++) {
      let j = i + k
      let lap = 0
      if (j < 0 || j >= count) {
        if (!loop) continue
        lap = j < 0 ? -1 : 1
        j -= lap * count
      }
      const d = (times[j]! + lap * period - times[i]!) / spread
      const o = j * 4
      const p = i * 4
      // q and −q are the same turn: added on the same side
      const dot = values[o]! * values[p]! + values[o + 1]! * values[p + 1]! + values[o + 2]! * values[p + 2]! + values[o + 3]! * values[p + 3]!
      const share = Math.exp(-0.5 * d * d) * (dot < 0 ? -1 : 1)
      x += values[o]! * share
      y += values[o + 1]! * share
      z += values[o + 2]! * share
      w += values[o + 3]! * share
    }
    const len = Math.hypot(x, y, z, w) || 1
    out[i * 4] = x / len
    out[i * 4 + 1] = y / len
    out[i * 4 + 2] = z / len
    out[i * 4 + 3] = w / len
  }
  if (loop) for (let c = 0; c < 4; c++) out[(n - 1) * 4 + c] = out[c]!
  return out
}

export type Ease = 'smooth' | 'in' | 'out' | 'linear'
export type Turn = readonly [number, number, number]

/** A moment of a move: how far (degrees) each bone is turned from where it is when standing. */
export interface MoveKey {
  /** When, 0…1 of the move. */
  at: number
  /** How this moment is reached: `in` speeds up (a blow), `out` slows down (a wind-up). */
  ease: Ease
  /** Knees bent by this many degrees, the feet staying on the ground. */
  crouch: number
  bones: Record<string, Turn>
}

const EASES: Record<Ease, (t: number) => number> = { smooth, in: (t) => t * t, out: (t) => 1 - (1 - t) * (1 - t), linear: (t) => t }
const STILL: Turn = [0, 0, 0]

/** The two keys around moment `at` and how far it is from the first to the second. Before the first and after the last key one stands still. */
function around(keys: readonly MoveKey[], at: number): [MoveKey | null, MoveKey | null, number] {
  let a: MoveKey | null = null
  for (const b of keys) {
    if (b.at >= at) {
      const from = a?.at ?? 0
      const t = b.at > from ? (at - from) / (b.at - from) : 1
      return [a, b, EASES[b.ease](t)]
    }
    a = b
  }
  const from = a?.at ?? 1
  return [a, null, from < 1 ? smooth((at - from) / (1 - from)) : 1]
}

/** Turn (degrees) of a bone at moment `at` (0…1) of a move. */
export function turnAt(keys: readonly MoveKey[], bone: string, at: number): [number, number, number] {
  const [a, b, t] = around(keys, at)
  const p = a?.bones[bone] ?? STILL
  const q = b?.bones[bone] ?? STILL
  return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t]
}

/** Bend of the knees (degrees) at moment `at` of a move. */
export function crouchAt(keys: readonly MoveKey[], at: number): number {
  const [a, b, t] = around(keys, at)
  const p = a?.crouch ?? 0
  return p + ((b?.crouch ?? 0) - p) * t
}
