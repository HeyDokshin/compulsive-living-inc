/**
 * Ground mist: how much of the picture it covers. It lies low, thickens with distance and leaves what is
 * by the player clear. Pure, tested in Vitest; `MIST_GLSL` is the same formula for the haze pass.
 */
export interface MistLook {
  /** Full up to this high over the ground at the focus (blocks), then thinner by e every `falloff` blocks. */
  top: number
  falloff: number
  /** The share of it that lies at the focus and before it (0…1); the rest gathers over `range` blocks beyond. */
  near: number
  range: number
  /** It never hides more than this (0…1). */
  most: number
}

/** How much mist (0…1) covers what is `height` over the focus and `distance` beyond it, on a day `mist` (0…1) misty. */
export function mistAt(height: number, distance: number, mist: number, look: MistLook): number {
  if (mist <= 0) return 0
  const low = Math.exp(-Math.max(0, height - look.top) / look.falloff)
  const far = look.near + (1 - look.near) * (1 - Math.exp(-Math.max(0, distance) / look.range))
  return Math.min(1, mist) * look.most * low * far
}

/** GLSL mirror of `mistAt`; the look is `vec4(top, falloff, near, range)`. */
export const MIST_GLSL = `
float mistAt(float height, float distance, float amount, vec4 look, float most) {
  float low = exp(-max(0.0, height - look.x) / look.y);
  float far = look.z + (1.0 - look.z) * (1.0 - exp(-max(0.0, distance) / look.w));
  return min(1.0, amount) * most * low * far;
}
`
