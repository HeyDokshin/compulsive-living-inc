import type { SceneUniforms } from './SceneUniforms'
import { Color, type Material } from 'three'
import { LIT_GLSL, LIT_ZONES } from './litZones'

/**
 * Things that light up at dusk: windows, lanterns, lamps. A model lists the palette characters that
 * glow (`glow` in its def); their vertices carry a `glow` weight, and the material adds a warm light
 * of their own colour, as strong as `uGlow` (0 by day, up in the evening — `lightsOn`). Bright enough
 * to bloom in the HDR chain. Models without glowing parts read 0 and stay as they were.
 */
export const createGlowUniforms = () => ({
  uGlow: { value: 0 },
  uGlowColor: { value: new Color('#ffc57a') },
  /** How much of the light is the warm lamp colour (the rest is the thing's own colour). */
  uGlowWarm: { value: 0.6 },
  /** Houses with a light of their own (`litZones.ts`): x, z, reach, share of the light; how many. */
  uLitZone: { value: new Float32Array(LIT_ZONES * 4) },
  uLitZones: { value: 0 },
})

/** A house's own light, by where it stands (its origin: one house, one light). */
const LIT_VERTEX = /* glsl */ `
if (glow > 0.0 && uLitZones > 0) {
  #ifdef USE_INSTANCING
    vGlow *= litAt((modelMatrix * instanceMatrix[3]).xz);
  #else
    vGlow *= litAt(modelMatrix[3].xz);
  #endif
}
`

/** Add the glow to a Lambert or standard material (keeps its own `onBeforeCompile`). */
export function withGlow<T extends Material>(uniforms: SceneUniforms, material: T): T {
  const prev = material.onBeforeCompile
  const prevKey = material.customProgramCacheKey.bind(material)
  material.onBeforeCompile = (shader, renderer) => {
    prev.call(material, shader, renderer)
    Object.assign(shader.uniforms, uniforms.glow)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nattribute float glow;\nvarying float vGlow;\n${LIT_GLSL}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvGlow = glow;\n${LIT_VERTEX}`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uGlow;\nuniform vec3 uGlowColor;\nuniform float uGlowWarm;\nvarying float vGlow;')
      .replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\ntotalEmissiveRadiance += mix(diffuseColor.rgb, uGlowColor, uGlowWarm) * (vGlow * uGlow);',
      )
  }
  material.customProgramCacheKey = () => `${prevKey()}|glow`
  return material
}

/**
 * How lit the windows are at `hour` (0…1): they come on over `fade` hours from `on`, dim to `late`
 * after midnight (people sleep), and go out over `fade` hours before `off`.
 */
export function lightsOn(hour: number, on: number, off: number, fade: number, late: number): number {
  const wrap = (x: number) => ((x % 24) + 24) % 24
  const since = wrap(hour - on)
  const span = wrap(off - on)
  if (since > span) return 0
  const f = Math.max(1e-3, fade)
  const base = Math.min(1, since / f, (span - since) / f)
  // after midnight the house goes quiet: a night-light
  const midnight = wrap(24 - on)
  const deep = since > midnight - 1 ? Math.min(1, (since - (midnight - 1)) / 1.5) : 0
  return Math.max(0, base) * (1 - (1 - late) * deep)
}

/** How lit the windows are on a gloomy day (0…1): none up to `from`, all from `full`. */
export function gloomLights(gloom: number, from: number, full: number): number {
  const t = Math.min(1, Math.max(0, (gloom - from) / Math.max(1e-3, full - from)))
  return t * t * (3 - 2 * t)
}
