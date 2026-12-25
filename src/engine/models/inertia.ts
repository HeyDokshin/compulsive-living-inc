/**
 * Springs for movement, worked out exactly for any length of a frame (the same path at 30, 60 or 144 a second).
 * Each is what is left of the way to where something should be: it goes to zero. Pure numbers, no three.js.
 */

/** How far off something is, and how fast that changes (a second). */
export interface Off {
  x: number
  v: number
}

/** The way left closed without a swing past the end, in about 3 / `pace` seconds. */
export function ease(off: Off, pace: number, dt: number): number {
  const k = Math.exp(-pace * dt)
  const c = off.v + pace * off.x
  off.x = (off.x + c * dt) * k
  off.v = (off.v - pace * c * dt) * k
  return off.x
}

/** The way left closed with a little swing past it (`damp` under 1: the lower, the longer it rings). */
export function bounce(off: Off, pace: number, damp: number, dt: number): number {
  if (damp >= 1) return ease(off, pace, dt)
  const k = Math.exp(-damp * pace * dt)
  const w = pace * Math.sqrt(1 - damp * damp)
  const c = Math.cos(w * dt)
  const s = Math.sin(w * dt)
  const b = (off.v + damp * pace * off.x) / w
  const x = off.x
  off.x = (x * c + b * s) * k
  off.v = k * (c * (b * w - damp * pace * x) - s * (x * w + damp * pace * b))
  return off.x
}

/** A length no longer than `most`, slowing down over the last `soft` of it instead of stopping dead. */
export function reachFor(length: number, most: number, soft: number): number {
  const from = most - soft
  return length <= from ? length : from + soft * (1 - Math.exp(-(length - from) / soft))
}
