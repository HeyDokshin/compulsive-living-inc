/**
 * Where rain water stands on flat ground: one field of hollows for the terrain shader and, line for
 * line, for the CPU (wet shoes, splashes), as snowCover.ts does for the snow's drifts. (The shader also
 * frays a puddle's edge a little over the ground's relief: the CPU leaves that out.)
 *
 * Pure: no three.js, no allocations, tested in Vitest.
 */
import { noise2, patch } from './snowCover'

/** Shared puddle uniforms (plain objects): how wet the ground is (0…1) and how far puddles spread at 1. */
export const createPuddleUniforms = () => ({
  uWetness: { value: 0 },
  /** The same for sand that drinks the rain (it dries first) and for ground the sky can't see (last): only how dark and shiny the ground is, puddles go by `uWetness`. */
  uWetOpen: { value: 0 },
  uWetShade: { value: 0 },
  uPuddles: { value: 0.26 },
})

/** Width of a puddle's rim in the field's units (from dry ground to standing water). */
export const PUDDLE_RIM = 0.03

/** 0…1: how deep a hollow the ground has at world (x, z). */
export function puddleField(x: number, z: number): number {
  return patch(x * 0.29 + 21.3, z * 0.29 + 8.9) * 0.7 + noise2(x * 0.9 + 3.1, z * 0.9 + 3.1) * 0.3
}

/** How much standing water there is at world (x, z) (0…1) when the ground is `wet`, puddles spread by `reach` and the block there `soaks`. */
export function puddleAt(x: number, z: number, wet: number, reach: number, soaks = 0): number {
  if (wet <= 0 || reach <= 0) return 0
  const line = 1 - wet * reach
  const t = Math.min(1, Math.max(0, (puddleField(x, z) - soaks - line) / PUDDLE_RIM))
  return t * t * (3 - 2 * t)
}

/**
 * The sky a puddle mirrors, into `out`: greyer than the sky (at night its blue is too deep for a mirror) and
 * darker on a gloomy day by `dim` (0…1), or a storm's puddles would outshine the walls round them.
 */
export function puddleSky(bg: readonly [number, number, number], gloom: number, dim: number, out: [number, number, number]): void {
  const grey = (bg[0] + bg[1] + bg[2]) / 3
  const k = (1 - dim * gloom) / 2
  out[0] = (bg[0] + grey) * k
  out[1] = (bg[1] + grey) * k
  out[2] = (bg[2] + grey) * k
}

/** GLSL mirror of the field and the mask (needs `SNOW_NOISE_GLSL`). */
export const PUDDLE_GLSL = `
uniform float uWetness;
uniform float uWetOpen;
uniform float uWetShade;
uniform float uPuddles;
float puddleField(vec2 xz) { return vPatch(xz * 0.29 + vec2(21.3, 8.9)) * 0.7 + vNoise(xz * 0.9 + 3.1) * 0.3; }
float puddleLine() { return 1.0 - uWetness * uPuddles; }
/** 0…1: standing water. */
float puddleMask(float field) { float e = puddleLine(); return smoothstep(e, e + ${PUDDLE_RIM}, field); }
`
