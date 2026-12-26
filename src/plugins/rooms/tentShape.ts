/**
 * The shape of a tent seen from inside (pure, tested in tests/plugins/rooms/tent.test.ts): a low wall of cloth, slopes up
 * to a ridge that runs from the door to the back, both ends hung straight. Blocks, from the middle of the room (x), its
 * back wall (z) and its floor (y).
 */
import type { RoomBox } from './shell'

export interface TentShape {
  /** The cloth stands this far from the middle on the ground, and goes straight up so far before it leans in. */
  half: number
  eave: number
  /** How high the ridge is. */
  ridge: number
  /** How far the slopes hang through between the poles. */
  sag: number
}

export type Point = [x: number, y: number, z: number]

/** The way over the cloth of one side, from the ground (0) to the ridge (1): how far out, how high (without its sag). */
export function overCloth(s: TentShape, v: number): readonly [x: number, y: number] {
  const slope = Math.hypot(s.half, s.ridge - s.eave)
  const at = v * (s.eave + slope)
  if (at <= s.eave) return [s.half, at]
  const k = (at - s.eave) / slope
  return [s.half * (1 - k), s.eave + (s.ridge - s.eave) * k]
}

/** How high the cloth hangs, at its lowest, `x` from the middle. */
export function clothHeight(s: TentShape, x: number): number {
  const k = 1 - Math.abs(x) / s.half
  return k <= 0 ? 0 : s.eave + (s.ridge - s.eave) * k - s.sag * Math.sin(Math.PI * k)
}

/** How far from the middle the cloth is at a height. */
const outAt = (s: TentShape, y: number): number => (y <= s.eave ? s.half : (s.half * (s.ridge - y)) / (s.ridge - s.eave))

/** The slope on one side (-1 west, 1 east), `long` blocks from the back to the door: `u` along it, `v` up it. */
export function slopeAt(s: TentShape, side: number, long: number, u: number, v: number, out: Point): void {
  const [x, y] = overCloth(s, v)
  const up = Math.max(0, (y - s.eave) / (s.ridge - s.eave))
  // it hangs through between the poles at its ends and is pinned along the ridge; folds run down from where it is tied
  const hang = Math.sin(Math.PI * up) * s.sag * (0.45 + 0.55 * Math.sin(Math.PI * u))
  const fold = Math.sin(u * Math.PI * 14 + Math.sin(u * 9) * 1.2) * 0.022 * (1 - up * 0.75)
  const lean = Math.sin(u * Math.PI * 3) ** 2 * 0.05 * (1 - up)
  out[0] = side * (x + (lean + fold) * Math.min(1, y / Math.max(0.01, s.eave)))
  out[1] = y - hang + fold * up
  out[2] = u * long
}

/** The cloth across the back: `u` from west to east, `v` from the ground up to the slopes. */
export function gableAt(s: TentShape, u: number, v: number, out: Point): void {
  const x = (u * 2 - 1) * s.half
  const top = clothHeight(s, x * 0.999) + s.sag * Math.sin(Math.PI * Math.max(0, 1 - Math.abs(x) / s.half))
  out[0] = x
  out[1] = v * top
  out[2] = Math.sin(x * 7 + Math.sin(x * 3)) * 0.018 * (1 - v * 0.6) + Math.sin(Math.PI * v) * 0.02
}

/** The way in: from the ground, where the two halves of the door part, up to the ridge. */
export interface Way {
  /** From the middle: where the halves hang on the ground. */
  from: number
  to: number
  /** How high the open half is tied back. */
  tied: number
}

/** The edge of a half of the door (-1 west, 1 east) at a height. */
export function flapEdge(s: TentShape, way: Way, side: number, y: number): number {
  const foot = side < 0 ? way.from : way.to
  if (y >= s.ridge) return 0
  const k = Math.max(0, (y - way.tied) / (s.ridge - way.tied))
  // tied back it bulges out over the tie and falls straight below it
  const slack = y < way.tied ? 0.07 * Math.sin((Math.PI * y) / way.tied) : 0
  return foot * (1 - k ** 1.7) - slack * Math.sign(side)
}

/** A half of the door: `u` from its edge out to the slope, `v` from the ground up to the ridge. */
export function flapAt(s: TentShape, way: Way, side: number, u: number, v: number, out: Point): void {
  const y = v * s.ridge
  const edge = flapEdge(s, way, side, y)
  const far = side * outAt(s, y)
  // the cloth drawn aside gathers by the edge
  const gather = Math.sin(u * Math.PI * 7) * 0.07 * (1 - u) * Math.sin(Math.PI * Math.min(1, v * 1.15))
  out[0] = edge + (far - edge) * u
  out[1] = y
  out[2] = gather + Math.sin(out[0] * 6) * 0.015
}

/** The middle of the tent in a room (its ring of walls included), how far its back and its door are, and how long it is. */
export const tentIn = (box: RoomBox) => ({ x: box.x0 + box.w / 2, back: box.z0 + 1, long: box.d - 2 })
