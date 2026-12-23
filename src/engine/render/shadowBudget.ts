/**
 * How finely the sun's shadow map covers the picture, and what cascades (several maps, the near ones over
 * less ground) would give for the same number of texels (HEY-201). Geometry only, no three.js: the numbers
 * behind the choice of one map, kept in a test.
 */

/** The picture, as the shadow map sees it. */
export interface ShadowView {
  /** Blocks from the focus to the top (and bottom) edge of the picture, across the view. */
  halfH: number
  /** Width / height of the picture. */
  aspect: number
  /** How steeply the camera looks down (radians). */
  pitch: number
  /** The lens: vertical field of view (radians). */
  fov: number
  /** Height of the picture (pixels). */
  rows: number
}

/** Where a row of the picture (`v`: −1 bottom … 1 top) meets flat ground: blocks along the view from the focus, and half its width. */
function row(view: ShadowView, v: number): { along: number; halfWidth: number } {
  const t = Math.tan(view.fov / 2)
  const distance = view.halfH / t
  const height = distance * Math.sin(view.pitch)
  // the ray of this row looks down less steeply towards the top of the picture
  const down = view.pitch - Math.atan(v * t)
  const reach = height / Math.sin(down)
  // how far the ray's end is along the camera's own axis: the picture widens with it
  const depth = reach * Math.cos(Math.atan(v * t))
  return { along: height / Math.tan(down) - distance * Math.cos(view.pitch), halfWidth: (view.halfH * view.aspect * depth) / distance }
}

/** Blocks of flat ground one pixel covers at row `v` (−1 bottom … 1 top): across the view and along it. */
export function pixelFootprint(view: ShadowView, v: number): { across: number; along: number } {
  const dv = 1e-4
  const a = row(view, v - dv)
  const b = row(view, v + dv)
  return { across: (a.halfWidth + b.halfWidth) / (view.rows * view.aspect), along: ((b.along - a.along) / (2 * dv)) * (2 / view.rows) }
}

/**
 * Half the side of the square of ground a shadow map must cover to hold the rows `v0…v1` of the picture however
 * the sun turns (the engine fits its one map so, `shadowHalf` in ViewCull), plus `margin` blocks for what casts
 * shadows into it.
 */
export function bandHalf(view: ShadowView, v0: number, v1: number, margin: number): number {
  const a = row(view, v0)
  const b = row(view, v1)
  return Math.hypot(Math.max(a.halfWidth, b.halfWidth), (b.along - a.along) / 2) + margin
}

/** Blocks of ground under one texel of a map `size` texels across that covers a square of half side `half`. */
export function mapTexel(half: number, size: number): number {
  return (2 * half) / size
}

export interface Cascade {
  /** Rows of the picture it covers. */
  from: number
  to: number
  /** Texels across. */
  side: number
  half: number
  texel: number
  /** How many times finer than the one map over the same rows (below 1: coarser). */
  gain: number
}

/**
 * Cascades with the texels of one map `size` across: the picture split at the rows `splits` (−1…1, rising),
 * each strip with a map of its own, all of the same side.
 */
export function cascadePlan(view: ShadowView, size: number, splits: readonly number[], margin: number): Cascade[] {
  const edges = [-1, ...splits, 1]
  const side = Math.floor(size / Math.sqrt(edges.length - 1))
  const one = mapTexel(bandHalf(view, -1, 1, margin), size)
  const plan: Cascade[] = []
  for (let i = 0; i + 1 < edges.length; i++) {
    const half = bandHalf(view, edges[i]!, edges[i + 1]!, margin)
    const texel = mapTexel(half, side)
    plan.push({ from: edges[i]!, to: edges[i + 1]!, side, half, texel, gain: one / texel })
  }
  return plan
}
