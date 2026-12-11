import { Vector2, Vector3, type Material } from 'three'
import { GI_FRAGMENT, GI_FRAGMENT_DECLS, GI_VERTEX, GI_VERTEX_DECLS, giUniforms } from './gi/giShader'
import { SINK, SNOW_NOISE_GLSL, snowUniforms } from './snowCover'
import { withWeather } from './surfaceWeather'

/**
 * Uniforms shared by every stylized material. Updating `.value` here updates all of them at once.
 * - uCurve: "rolling world" — the ground bends away from the camera focus, like a small planet
 * - uTime: drives water ripples and swaying plants
 */
export const styleUniforms = {
  uTime: { value: 0 },
  uCurve: { value: 0 },
  uCurveCenter: { value: new Vector3() },
  uCurveDir: { value: new Vector2(0, -1) },
  uWaterSpeed: { value: 1 },
  /** How hard plants sway (1 = a light breeze). */
  uWind: { value: 1 },
  /** Rime on the ground and the plants (0…1). */
  uFrost: { value: 0 },
}

export interface StyleOptions {
  /** Sway amplitude for plants (world units per unit of height). 0 = static. */
  sway?: number
  /** Scroll the texture over time (water). */
  flowUv?: boolean
  /** Hide ground plants (grass, weeds, blooms) cleanly underneath snow slabs using the exact snow drift field. */
  hideUnderSnow?: boolean
  /** A thing standing outdoors: snow lies on it, rain wets it, lamps light it (see surfaceWeather.ts). */
  weather?: boolean
}

const DECLS = `
uniform float uTime;
uniform float uCurve;
uniform vec3 uCurveCenter;
uniform vec2 uCurveDir;
uniform float uWaterSpeed;
uniform float uWind;
`

/**
 * Make any three.js material follow the game's look (world curvature, optional sway / flowing UVs).
 * Chains with an existing `onBeforeCompile`. Shadows stay computed on the unbent world, which keeps
 * them glued to the surfaces they fall on.
 */
export function stylize<T extends Material>(material: T, opts: StyleOptions = {}): T {
  const prev = material.onBeforeCompile
  const prevKey = material.customProgramCacheKey.bind(material)
  const sway = opts.sway ?? 0
  const hideUnderSnow = opts.hideUnderSnow === true
  material.onBeforeCompile = (shader, renderer) => {
    prev.call(material, shader, renderer)
    Object.assign(shader.uniforms, styleUniforms)
    if (hideUnderSnow) Object.assign(shader.uniforms, snowUniforms)
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\n' + DECLS + (hideUnderSnow ? SNOW_NOISE_GLSL : ''))
    if (hideUnderSnow) {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        if (uSnow > 0.0) {
          vec3 snowBase = vec3(0.0);
          #ifdef USE_INSTANCING
            snowBase = instanceMatrix[3].xyz;
          #endif
          vec2 snowXZ = (modelMatrix * vec4(snowBase, 1.0)).xz;
          float sLine = snowLine();
          // plants sink as the snow gets deeper: their tips still stand out of its thin rim
          float sKeep = 1.0 - smoothstep(sLine, sLine + uSnowEdge * ${SINK}, snowDrift(snowXZ));
          transformed *= sKeep;
        }`,
      )
    }
    if (sway > 0) {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        {
          vec3 swayBase = vec3(0.0);
          #ifdef USE_INSTANCING
            swayBase = instanceMatrix[3].xyz;
          #endif
          float ph = uTime * 1.6 + swayBase.x * 0.37 + swayBase.z * 0.53;
          float k = max(transformed.y, 0.0) * ${sway.toFixed(4)} * uWind;
          transformed.x += sin(ph) * k;
          transformed.z += cos(ph * 0.8) * k * 0.6;
        }`,
      )
    }
    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      if (uCurve > 0.0) {
        vec4 cw = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          cw = instanceMatrix * cw;
        #endif
        cw = modelMatrix * cw;
        float dd = dot(cw.xz - uCurveCenter.xz, uCurveDir);
        cw.y -= uCurve * dd * dd;
        mvPosition = viewMatrix * cw;
        gl_Position = projectionMatrix * mvPosition;
      }`,
    )
    // lit materials take the island's bounced light (see gi/IrradianceVolume)
    if (shader.fragmentShader.includes('#include <lights_fragment_begin>') && shader.vertexShader.includes('#include <project_vertex>')) {
      Object.assign(shader.uniforms, giUniforms)
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\n' + GI_VERTEX_DECLS)
        .replace('#include <project_vertex>', '#include <project_vertex>\n' + GI_VERTEX)
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\n' + GI_FRAGMENT_DECLS)
        .replace('#include <lights_fragment_begin>', '#include <lights_fragment_begin>\n' + GI_FRAGMENT)
    }
    if (opts.flowUv) {
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\n' + DECLS)
        .replace('fract(vMapUv)', 'fract(vMapUv + vec2(uTime * 0.045, uTime * 0.03) * uWaterSpeed)')
    }
  }
  material.customProgramCacheKey = () => `${prevKey()}|style:${sway}:${opts.flowUv ? 1 : 0}:${hideUnderSnow ? 1 : 0}:gi`
  material.needsUpdate = true
  return opts.weather ? withWeather(material) : material
}
