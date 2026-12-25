export interface Spring {
  /** Where it is, and how fast it goes (a second). */
  x: number
  v: number
}

/**
 * A critically damped spring towards `to`, some `late` seconds behind what it follows: it starts and stops softly
 * and never swings past. Exact, so frames of any length come out the same. Mutates `s`.
 */
export function spring(s: Spring, to: number, late: number, dt: number): void {
  if (late <= 0) {
    s.x = to
    s.v = 0
    return
  }
  const w = 2 / late
  const off = s.x - to
  const push = (s.v + w * off) * dt
  const fade = Math.exp(-w * dt)
  s.v = (s.v - w * push) * fade
  s.x = to + (off + push) * fade
}
