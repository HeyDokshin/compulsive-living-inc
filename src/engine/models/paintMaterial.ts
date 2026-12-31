import type { SceneUniforms } from '../render/SceneUniforms'
import { Color, Vector3, type Material, type Texture } from 'three'
import { PATTERN_DECLS, PATTERN_SAMPLE, type PatternUniforms } from '../render/characterMaterial'
import { LIT_GLSL } from '../render/litZones'
import { stylize } from '../render/style'
import type { ModelSpec } from '../types'
import type { ModelDef } from './defs'
import type { MeshModel } from './MeshLibrary'
import { plainMaterial } from './plainMaterial'

/**
 * Things from glTF files painted zone by zone (`mesh.paint`): the file's mask tells the zones apart (green `b`, blue
 * `c`, neither `a`), the palette gives each its colour, and the picture keeps its light and dark: grain, folds, nails.
 */
const ZONES = ['a', 'b', 'c'] as const
export type Zone = (typeof ZONES)[number]
/** A zone left as it is in the picture. */
const OWN = 'own'

const zoneColor = (def: ModelDef, palette: Record<string, string> | undefined, zone: Zone) => palette?.[zone] ?? def.palette[zone] ?? OWN

/** What tells one paint of a thing from another ('' for things that aren't painted so). */
export function paintKey(def: ModelDef, palette?: Record<string, string>, pattern?: ModelSpec['pattern']): string {
  if (!def.mesh?.paint) return ''
  return `|paint:${ZONES.map((z) => zoneColor(def, palette, z)).join(',')}${pattern ? `|${JSON.stringify(pattern)}` : ''}`
}

/** The material of one paint: they all share a program, only the colours differ. */
export function paintMaterial(uniforms: SceneUniforms, model: MeshModel, def: ModelDef, palette?: Record<string, string>, pattern?: PatternUniforms): Material {
  const spec = def.mesh!
  const colors = ZONES.map((z) => zoneColor(def, palette, z))
  const only = (zone?: Zone) => new Vector3(...ZONES.map((z) => (z === zone ? 1 : 0)))
  const own: Record<string, { value: unknown }> = {
    uMask: { value: model.mask as Texture },
    uPaint: { value: colors.map((c) => new Color(c === OWN ? '#ffffff' : c)) },
    uPainted: { value: new Vector3(...colors.map((c) => (c === OWN ? 0 : 1))) },
    uMean: { value: new Vector3(...model.mean.map((m) => (m > 0 ? m * spec.bright : 1))) },
    uLit: { value: only(spec.paint!.glow).multiplyScalar(spec.paint!.light) },
    uPatZone: { value: only(spec.paint!.pattern) },
    uGlow: uniforms.glow.uGlow,
    uGlowColor: uniforms.glow.uGlowColor,
    uGlowWarm: uniforms.glow.uGlowWarm,
    uLitZone: uniforms.glow.uLitZone,
    uLitZones: uniforms.glow.uLitZones,
    ...pattern,
  }
  const material = plainMaterial(model, spec.bright)
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, own)
    // a house's own light: its windows dim while nobody is in (see litZones.ts)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying float vLit;\n${LIT_GLSL}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${LIT_VERTEX}`)
    if (pattern)
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vMatPos;\nvarying vec3 vObjNormal;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMatPos = position;\nvObjNormal = normal;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${DECLS}${pattern ? `varying vec3 vMatPos;\nvarying vec3 vObjNormal;\n${PATTERN_DECLS}` : ''}`)
      .replace('#include <map_fragment>', `#include <map_fragment>\n${PAINT}${pattern ? PATTERN : ''}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${GLOW}`)
  }
  material.customProgramCacheKey = () => (pattern ? 'paint|pattern' : 'paint')
  return stylize(uniforms, material, { shadeLoops: true })
}

const LIT_VERTEX = /* glsl */ `
vLit = 1.0;
if (uLitZones > 0) {
  #ifdef USE_INSTANCING
    vLit = litAt((modelMatrix * instanceMatrix[3]).xz);
  #else
    vLit = litAt(modelMatrix[3].xz);
  #endif
}
`

const DECLS = `
uniform sampler2D uMask;
uniform vec3 uPaint[3];
uniform vec3 uPainted;
uniform vec3 uMean;
uniform vec3 uLit;
uniform vec3 uPatZone;
uniform float uGlow;
uniform vec3 uGlowColor;
uniform float uGlowWarm;
varying float vLit;
`

const PAINT = `
  vec3 zone;
  {
    vec2 m = smoothstep(0.35, 0.65, texture2D(uMask, vMapUv).gb);
    zone = vec3((1.0 - m.x) * (1.0 - m.y), m.x * (1.0 - m.y), m.y);
    float lum = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
    float tone = clamp(pow(lum / max(dot(zone, uMean), 1e-4), 0.75), 0.35, 1.7);
    vec3 paint = (uPaint[0] * zone.x + uPaint[1] * zone.y + uPaint[2] * zone.z) * tone;
    diffuseColor.rgb = mix(diffuseColor.rgb, paint, dot(zone, uPainted));
  }
`

const PATTERN = `
  {
    vec3 bare = diffuseColor.rgb;
    ${PATTERN_SAMPLE}
    diffuseColor.rgb = mix(bare, diffuseColor.rgb, dot(zone, uPatZone));
  }
`

// the warm light comes through the shade: a red one glows red
const GLOW = `
  {
    vec3 shade = diffuseColor.rgb / max(max(diffuseColor.r, diffuseColor.g), max(diffuseColor.b, 0.05));
    totalEmissiveRadiance += mix(diffuseColor.rgb, uGlowColor * shade, uGlowWarm) * (dot(zone, uLit) * uGlow * vLit);
  }
`
