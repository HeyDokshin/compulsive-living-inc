import { DataTexture, LinearFilter, RedFormat, RepeatWrapping } from 'three'
import { hash12 } from '../snowCover'

/** Cells after which the noise repeats. */
const SIZE = 128

/** Random values, a texel per cell: `tNoise` reads its four corners at once, where `vNoise` works out four hashes. */
function noiseTexture(): DataTexture {
  const data = new Uint8Array(SIZE * SIZE)
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) data[y * SIZE + x] = hash12(x, y) * 255
  const tex = new DataTexture(data, SIZE, SIZE, RedFormat)
  tex.wrapS = tex.wrapT = RepeatWrapping
  tex.magFilter = tex.minFilter = LinearFilter
  tex.needsUpdate = true
  return tex
}

export const noiseUniforms = { uNoise: { value: noiseTexture() } }

/**
 * Noise for looks alone (ragged edges, tints): as `vNoise` and `vPatch`, but from a texture. What the
 * CPU works out too (where snow and puddles lie) stays with those.
 */
export const NOISE_TEXTURE_GLSL = `
uniform sampler2D uNoise;
float tNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = p - i;
  return textureLod(uNoise, (i + f * f * (3.0 - 2.0 * f) + 0.5) / ${SIZE.toFixed(1)}, 0.0).r;
}
float tPatch(vec2 p) { return smoothstep(0.15, 0.85, tNoise(p) * 0.7 + tNoise(p * 2.3 + 7.1) * 0.3); }
`
