/** Things on a small spring: a door that swings to and stops, a flag that shakes as it comes up. */
export interface Swing {
  /** Where it is, and how fast it goes (a second). */
  x: number
  v: number
}

/** The longest step it is counted in (seconds): longer frames take several. */
const STEP = 1 / 60

/**
 * Move it towards `to`: `beats` — how many times a second it would swing there and back; `rings` — how much it goes on
 * swinging (0: it comes to rest at once, 0.9: for long). True while it still moves. Mutates `s`.
 */
export function swing(s: Swing, to: number, beats: number, rings: number, dt: number): boolean {
  if (s.x === to && s.v === 0) return false
  const w = 2 * Math.PI * beats
  for (let left = Math.min(dt, 0.25); left > 0; left -= STEP) {
    const h = Math.min(STEP, left)
    s.v = (s.v - w * w * (s.x - to) * h) / (1 + 2 * (1 - rings) * w * h)
    s.x += s.v * h
  }
  if (Math.abs(s.x - to) < 1e-3 && Math.abs(s.v) < 1e-2) {
    s.x = to
    s.v = 0
  }
  return true
}
