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
