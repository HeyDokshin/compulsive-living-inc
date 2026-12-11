/**
 * Where rain water stands on flat ground: one field of hollows for the terrain shader and, line for
 * line, for the CPU (wet shoes, splashes), as snowCover.ts does for the snow's drifts. (The shader also
 * frays a puddle's edge a little over the ground's relief: the CPU leaves that out.)
 *
 * Pure: no three.js, no allocations, tested in Vitest.
 */
import { noise2, patch } from './snowCover'

/** Shared puddle uniforms (plain objects): how wet the ground is (0…1) and how far puddles spread at 1. */
export const puddleUniforms = {
  uWetness: { value: 0 },
  uPuddles: { value: 0.26 },
}

/** Width of a puddle's rim in the field's units (from dry ground to standing water). */
const RIM = 0.03

/** 0…1: how deep a hollow the ground has at world (x, z). */
export function puddleField(x: number, z: number): number {
  return patch(x * 0.29 + 21.3, z * 0.29 + 8.9) * 0.7 + noise2(x * 0.9 + 3.1, z * 0.9 + 3.1) * 0.3
}

/** How much standing water there is at world (x, z) (0…1) when the ground is `wet`, puddles spread by `reach` and the block there `soaks`. */
export function puddleAt(x: number, z: number, wet: number, reach: number, soaks = 0): number {
  if (wet <= 0 || reach <= 0) return 0
  const line = 1 - wet * reach
  const t = Math.min(1, Math.max(0, (puddleField(x, z) - soaks - line) / RIM))
  return t * t * (3 - 2 * t)
}

/** GLSL mirror of the above (needs `SNOW_NOISE_GLSL`). */
export const PUDDLE_GLSL = `
uniform float uWetness;
uniform float uPuddles;
float puddleField(vec2 xz) { return vPatch(xz * 0.29 + vec2(21.3, 8.9)) * 0.7 + vNoise(xz * 0.9 + 3.1) * 0.3; }
float puddleLine() { return 1.0 - uWetness * uPuddles; }
/** 0…1: standing water. */
float puddleMask(float field) { float e = puddleLine(); return smoothstep(e, e + ${RIM}, field); }
`
