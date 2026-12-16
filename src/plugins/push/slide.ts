/**
 * Pushing a thing along the cells (pure, tested in tests/push.test.ts). The thing is always in one cell or
 * the next: `at` (0…1) is how much of the way to its cell has been shown.
 */
export interface Slide {
  at: number
  /** Let go early: it goes back to the cell it came from. */
  back: boolean
}

/** Which way one pushes from a cell: straight on from where one stands; null — not right beside it. */
export function pushDir(fromX: number, fromZ: number, x: number, z: number): { dx: number; dz: number } | null {
  const dx = x - fromX
  const dz = z - fromZ
  return Math.abs(dx) + Math.abs(dz) === 1 ? { dx, dz } : null
}

/** Is it being pushed on: nothing but the button held, or walking against it (within `cone`, a cosine) — not away or past it? */
export function leans(ix: number, iz: number, dx: number, dz: number, cone: number): boolean {
  const len = Math.hypot(ix, iz)
  return len < 0.01 || (ix * dx + iz * dz) / len >= cone
}

/**
 * One tick of the way. Let go, it comes to rest at `settle` times the pace, in the cell ahead or,
 * turned `back`, in the one it left. True: at rest.
 */
export function slide(s: Slide, step: number, held: boolean, settle: number): boolean {
  if (s.back) {
    s.at = Math.max(0, s.at - step * settle)
    return s.at === 0
  }
  s.at = Math.min(1, s.at + step * (held ? 1 : settle))
  return s.at === 1
}
