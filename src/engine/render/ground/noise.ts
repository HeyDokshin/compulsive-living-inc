import { DataTexture, LinearFilter, RGBAFormat, RepeatWrapping } from 'three'
import { hash12 } from '../snowCover'

/** Cells after which the noise repeats. */
export const NOISE_SIZE = 128
/** Noise in space (`noise3`) is this noise in layers, each so many cells further along than the one under it. */
export const LAYER_STEP = [37, 17] as const

/**
 * Build RGBA noise data: R = value in [0,1], G/B = 0.5 + 0.5 * central difference (d/dx, d/dy), A = the value
 * a layer further (`LAYER_STEP`): noise in space reads both layers it lies between at once.
 * Pure helper (no WebGL) so it can be unit-tested in Vitest.
 */
export function buildNoiseData(size = NOISE_SIZE): Uint8Array {
  const h = new Float32Array(size * size)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) h[y * size + x] = hash12(x, y)
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size
    const yp = (y + 1) % size
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size
      const xp = (x + 1) % size
      const o = (y * size + x) * 4
      data[o] = Math.round(h[y * size + x]! * 255)
      data[o + 1] = Math.round((0.5 + 0.5 * (h[y * size + xp]! - h[y * size + xm]!)) * 255)
      data[o + 2] = Math.round((0.5 + 0.5 * (h[yp * size + x]! - h[ym * size + x]!)) * 255)
      data[o + 3] = Math.round(h[((y + LAYER_STEP[1]) % size) * size + ((x + LAYER_STEP[0]) % size)]! * 255)
    }
  }
  return data
}

/** Random values + gradients, a texel per cell: `tNoise` reads its four corners at once, `tNoiseGrad` also returns (d/dx, d/dy). */
function noiseTexture(): DataTexture {
  const tex = new DataTexture(buildNoiseData(NOISE_SIZE), NOISE_SIZE, NOISE_SIZE, RGBAFormat)
  tex.wrapS = tex.wrapT = RepeatWrapping
  tex.magFilter = tex.minFilter = LinearFilter
  tex.needsUpdate = true
  return tex
}

export const createNoiseUniforms = () => ({ uNoise: { value: noiseTexture() } })

/**
 * Noise for looks alone (ragged edges, tints, wave/snow slopes): as `vNoise` and `vPatch`, but from a texture. What the
 * CPU works out too (where snow and puddles lie) stays with those. (Two parts of one shader may both bring it.)
 */
export const NOISE_TEXTURE_GLSL = `
#ifndef NOISE_TEXTURE
#define NOISE_TEXTURE
uniform sampler2D uNoise;
float tNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = p - i;
  return textureLod(uNoise, (i + f * f * (3.0 - 2.0 * f) + 0.5) / ${NOISE_SIZE.toFixed(1)}, 0.0).r;
}
vec3 tNoiseGrad(vec2 p) {
  vec2 i = floor(p);
  vec2 f = p - i;
  vec3 s = textureLod(uNoise, (i + f * f * (3.0 - 2.0 * f) + 0.5) / ${NOISE_SIZE.toFixed(1)}, 0.0).rgb;
  return vec3(s.x, s.yz - 0.5);
}
/** Smooth noise in space (0…1). */
float noise3(vec3 p) {
  float layer = floor(p.z);
  float f = p.z - layer;
  vec2 q = p.xy + layer * vec2(${LAYER_STEP.map((v) => v.toFixed(1)).join(', ')});
  vec2 i = floor(q);
  vec2 g = q - i;
  vec2 s = textureLod(uNoise, (i + g * g * (3.0 - 2.0 * g) + 0.5) / ${NOISE_SIZE.toFixed(1)}, 0.0).ra;
  return mix(s.x, s.y, f * f * (3.0 - 2.0 * f));
}
float tPatch(vec2 p) { return smoothstep(0.15, 0.85, tNoise(p) * 0.7 + tNoise(p * 2.3 + 7.1) * 0.3); }
#endif
`
