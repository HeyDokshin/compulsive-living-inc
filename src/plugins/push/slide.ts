/**
 * Pushing and pulling a thing (pure, tested in tests/plugins/push/push.test.ts). The thing is always in one place or the
 * next, half a cell on: `at` (0…1) is how much of the way to its place has been shown.
 */
export interface Slide {
  at: number
  /** Let go early: it goes back to the place it came from. */
  back: boolean
  /** What of the last tick was left over at the place ahead: the next step begins with it, or it would slow down there. */
  past: number
}

export interface Box {
  x0: number
  z0: number
  x1: number
  z1: number
}
export interface Grip {
  /** Which way the thing is from the hands. */
  dx: number
  dz: number
  /** Where one stands holding it. */
  x: number
  z: number
}

/**
 * Taking hold of a thing from (x, z): of the side one stands at, no further than `reach` from it; standing `gap`
 * away, the shoulders within its edge where it is wide enough. Null: past a corner, too far, or inside it.
 */
export function gripAt(x: number, z: number, b: Box, reach: number, gap: number, shoulder: number): Grip | null {
  const ox = x < b.x0 ? x - b.x0 : x > b.x1 ? x - b.x1 : 0
  const oz = z < b.z0 ? z - b.z0 : z > b.z1 ? z - b.z1 : 0
  const ax = Math.abs(ox)
  const az = Math.abs(oz)
  if (Math.max(ax, az) > reach || ax === az || Math.min(ax, az) > shoulder) return null
  const within = (v: number, lo: number, hi: number) => (hi - lo <= shoulder * 2 ? (lo + hi) / 2 : Math.min(hi - shoulder, Math.max(lo + shoulder, v)))
  if (ax > az) {
    const dx = ox < 0 ? 1 : -1
    return { dx, dz: 0, x: (dx > 0 ? b.x0 : b.x1) - dx * gap, z: within(z, b.z0, b.z1) }
  }
  const dz = oz < 0 ? 1 : -1
  return { dx: 0, dz, x: within(x, b.x0, b.x1), z: (dz > 0 ? b.z0 : b.z1) - dz * gap }
}

/** Against the thing (1: push), away from it (−1: pull), or neither (0); `cone`, a cosine, is how straight it has to be. */
export function leans(ix: number, iz: number, dx: number, dz: number, cone: number): 1 | -1 | 0 {
  const len = Math.hypot(ix, iz)
  if (len < 0.01) return 0
  const to = (ix * dx + iz * dz) / len
  return to >= cone ? 1 : to <= -cone ? -1 : 0
}

/**
 * One tick of the way. Let go, it comes to rest at `settle` times the pace, in the place ahead or,
 * turned `back`, in the one it left. True: at rest.
 */
export function slide(s: Slide, step: number, held: boolean, settle: number): boolean {
  if (s.back) {
    s.at = Math.max(0, s.at - step * settle)
    return s.at === 0
  }
  const to = s.at + step * (held ? 1 : settle)
  s.past = Math.max(0, to - 1)
  s.at = Math.min(1, to)
  return s.at === 1
}
