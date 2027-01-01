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

/**
 * A swinging bone's turns (quaternions, four numbers a key) swung `by` times as far about their
 * middle: longer steps out of a short-stepping walk. Returns new values.
 */
export function stretchTurns(values: ArrayLike<number>, by: number): Float32Array {
  const out = Float32Array.from(values)
  const n = values.length
  // the middle: the average turn (all added on the first one's side)
  let mx = 0
  let my = 0
  let mz = 0
  let mw = 0
  for (let o = 0; o + 3 < n; o += 4) {
    const side = values[o]! * values[0]! + values[o + 1]! * values[1]! + values[o + 2]! * values[2]! + values[o + 3]! * values[3]! < 0 ? -1 : 1
    mx += values[o]! * side
    my += values[o + 1]! * side
    mz += values[o + 2]! * side
    mw += values[o + 3]! * side
  }
  const len = Math.hypot(mx, my, mz, mw)
  if (!len || by === 1) return out
  mx /= len
  my /= len
  mz /= len
  mw /= len
  for (let o = 0; o + 3 < n; o += 4) {
    const x = values[o]!
    const y = values[o + 1]!
    const z = values[o + 2]!
    const w = values[o + 3]!
    // from the middle to this key (middle⁻¹ · key), the short way round
    let dx = mw * x - mx * w - my * z + mz * y
    let dy = mw * y + mx * z - my * w - mz * x
    let dz = mw * z - mx * y + my * x - mz * w
    let dw = mw * w + mx * x + my * y + mz * z
    if (dw < 0) ((dx = -dx), (dy = -dy), (dz = -dz), (dw = -dw))
    const sin = Math.hypot(dx, dy, dz)
    if (sin < 1e-6) continue
    const half = Math.atan2(sin, dw) * by
    const k = Math.sin(half) / sin
    dx *= k
    dy *= k
    dz *= k
    dw = Math.cos(half)
    out[o] = mw * dx + mx * dw + my * dz - mz * dy
    out[o + 1] = mw * dy - mx * dz + my * dw + mz * dx
    out[o + 2] = mw * dz + mx * dy - my * dx + mz * dw
    out[o + 3] = mw * dw - mx * dx - my * dy - mz * dz
  }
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
  /** The palms are together at this moment (see `meet.ts`). */
  meet?: boolean
  bones: Record<string, Turn>
}

/** (`out` starts from rest all the same, only sooner: a wind-up is quick, not a jerk) */
const EASES: Record<Ease, (t: number) => number> = { smooth, in: (t) => t * t, out: (t) => smooth(t ** 0.72), linear: (t) => t }
const STILL: Turn = [0, 0, 0]

/**
 * How fast a value passes through key `i` (a unit of the move): keys on the way somewhere are passed
 * without a stop, at a turning point it comes to rest. Only between two `smooth` stretches.
 */
function pass(keys: readonly MoveKey[], i: number, of: (k: MoveKey | undefined) => number): number {
  const key = keys[i]
  const next = keys[i + 1]
  if (!key || key.ease !== 'smooth' || (next && next.ease !== 'smooth')) return 0
  const before = key.at - (keys[i - 1]?.at ?? 0)
  const after = (next?.at ?? 1) - key.at
  if (before <= 0 || after <= 0) return 0
  const a = (of(key) - of(keys[i - 1])) / before
  const b = (of(next) - of(key)) / after
  // the harmonic mean never swings past a key
  return a * b > 0 ? (2 * a * b) / (a + b) : 0
}

/** A value of the keys at moment `at`. Before the first and after the last key one stands still (0). */
function valueAt(keys: readonly MoveKey[], at: number, of: (k: MoveKey | undefined) => number): number {
  let i = 0
  while (i < keys.length && keys[i]!.at < at) i++
  const from = keys[i - 1]?.at ?? 0
  const to = keys[i]?.at ?? 1
  const p = of(keys[i - 1])
  const q = of(keys[i])
  const lasts = to - from
  if (lasts <= 0) return q
  const t = Math.min(1, Math.max(0, (at - from) / lasts))
  const ease = keys[i]?.ease ?? 'smooth'
  if (ease !== 'smooth') return p + (q - p) * EASES[ease](t)
  const back = t - 1
  return p + (q - p) * smooth(t) + lasts * (t * back * back * pass(keys, i - 1, of) + t * t * back * pass(keys, i, of))
}

/** Turn (degrees) of a bone at moment `at` (0…1) of a move. */
export function turnAt(keys: readonly MoveKey[], bone: string, at: number): [number, number, number] {
  const axis = (c: 0 | 1 | 2) => valueAt(keys, at, (k) => (k?.bones[bone] ?? STILL)[c])
  return [axis(0), axis(1), axis(2)]
}

/** Bend of the knees (degrees) at moment `at` of a move. */
export function crouchAt(keys: readonly MoveKey[], at: number): number {
  return valueAt(keys, at, (k) => k?.crouch ?? 0)
}

/** Nobody is glanced at from further off than this (blocks). */
export const GLANCE_REACH = 5

/** Mix a quiet idle glance with attention to someone nearby and in front, in shares of the head overlay. */
export function glanceToward(idle: number, yaw: number, dx: number, dy: number, dz: number): number {
  const distance = Math.hypot(dx, dz)
  if (distance >= GLANCE_REACH || Math.abs(dy) >= 1.5) return idle
  const angle = turned(yaw, Math.atan2(dx, dz))
  const near = smooth((GLANCE_REACH - distance) / 2) * smooth((distance - 0.35) / 0.55) * smooth((1.5 - Math.abs(dy)) / 0.75)
  const ahead = smooth((Math.PI / 2 - Math.abs(angle)) / (Math.PI / 4))
  return idle + (within(angle / (Math.PI / 6), 1) - idle) * near * ahead
}

/** The short way round from one heading to another (radians, −π…π). */
export function turned(from: number, to: number): number {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from))
}

export const within = (v: number, most: number): number => Math.min(most, Math.max(-most, v))
