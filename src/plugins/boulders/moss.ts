/**
 * Where moss grows on a rock: on its top and on the side the midday sun doesn't reach, thick where the rock stands
 * by water, thin on a dry one, never on the sunlit side of a dry rock or underneath. Pure: no three.js.
 */

export interface MossRules {
  /** How much moss at most (0…1 of the moss colour). */
  amount: number
  /** Share of it a dry rock keeps (0…1). */
  dry: number
  /** How much the midday sun on a side keeps moss off it (0…1). */
  lit: number
  /** Water further than this (blocks) leaves a rock dry. */
  reach: number
}

const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/**
 * Moss on a face looking (nx, ny, nz) (unit, world), the midday sun from `noon` (x, z; unit), the rock's dampness
 * (0…1) and the patchiness there (0…1): how far the stone's colour turns to moss.
 */
export function mossOn(nx: number, ny: number, nz: number, noon: readonly [number, number], damp: number, patchy: number, r: MossRules): number {
  if (ny < -0.2) return 0
  const facing = nx * noon[0] + nz * noon[1]
  const upright = 1 - Math.abs(ny)
  const top = smooth(0.55, 1, ny)
  const shade = smooth(-0.3, 0.7, -facing)
  const potential = Math.max(top, upright * shade)
  const sunlit = Math.max(0, facing) * upright
  const wet = r.dry + (1 - r.dry) * Math.min(1, Math.max(0, damp))
  return Math.min(1, potential * patchy * r.amount * wet * (1 - r.lit * sunlit))
}

/** How damp a rock at (x, z) is (0…1): 1 at the water's edge, nothing beyond `reach`. `water(x, z)` > 0 is a water cell. */
export function dampness(x: number, z: number, water: (x: number, z: number) => number, reach: number): number {
  if (reach <= 0) return 0
  let best = reach
  const r = Math.ceil(reach)
  const cx = Math.floor(x)
  const cz = Math.floor(z)
  for (let j = cz - r; j <= cz + r; j++)
    for (let i = cx - r; i <= cx + r; i++) {
      if (!(water(i, j) > 0)) continue
      const d = Math.hypot(i + 0.5 - x, j + 0.5 - z)
      if (d < best) best = d
    }
  return Math.max(0, 1 - best / reach)
}
