import type { SceneUniforms } from './SceneUniforms'
import { addMicroBevel } from './microBevel'
import { applyWaterLight, type WaterEffect } from './waterLight'
import { Vector2, Vector3, type Material } from 'three'
import { GI_FRAGMENT, GI_FRAGMENT_DECLS, GI_VERTEX, GI_VERTEX_DECLS } from './gi/giShader'
import { withLamps, type LampShade } from './lampShade'
import { keepingLoops, roughly } from './pcss'
import { PUDDLE_GLSL } from './puddles'
import { SINK, SNOW_NOISE_GLSL } from './snowCover'
import { withWeather } from './surfaceWeather'
import { gustWave, WIND_DELAY, WIND_GLSL } from './wind'

/**
 * Uniforms shared by every stylized material. Updating `.value` here updates all of them at once.
 * - uCurve: "rolling world" — the ground bends away from the camera focus, like a small planet
 * - uTime: drives water ripples and swaying plants
 */
export const createStyleUniforms = () => ({
  uTime: { value: 0 },
  uCurve: { value: 0 },
  uCurveCenter: { value: new Vector3() },
  uCurveDir: { value: new Vector2(0, -1) },
  uWaterSpeed: { value: 1 },
  /** How hard plants sway (1 = a light breeze). */
  uWind: { value: 1 },
  /** The gusts crossing the island (see wind.ts): their wave. */
  uGust: { value: gustWave(22, 5, 0.7) },
  uFoliageLight: { value: 0 },
  /** Where the midday sun stands (x, z towards it): the side of things that gets the most sun (light.sunAzimuth). */
  uNoon: { value: new Vector2(0, 1) },
  /** Moss at the foot of trunks on their shaded side (0…1). */
  uTrunkMoss: { value: 0 },
  /** The single leaves on crowns close up: are they out (0…1, going from one to the other), and how far from the middle of the view they show (blocks). */
  uLeafCards: { value: new Vector2(0, 1) },
  /** Rime on the ground and the plants (0…1). */
  uFrost: { value: 0 },
})

/** Moss on trunks (how much, 0…1) and the side the midday sun stands on (azimuth, degrees). */
export function placeMoss(style: ReturnType<typeof createStyleUniforms>, trunkMoss: number, sunAzimuth: number): void {
  style.uTrunkMoss.value = trunkMoss
  const noon = (sunAzimuth * Math.PI) / 180
  style.uNoon.value.set(Math.sin(noon), Math.cos(noon))
}

/** Once out, the single leaves stay till the view is this share of their zoom: a hand that rests on the line doesn't make them flicker. */
const LEAVES_STAY = 0.94

/**
 * The single leaves on crowns as the view comes near (`render.vegetation.leaves`); how far off trees show them (0: none
 * now). They are out or they are not, wherever the camera stops: only time brings them, crown by crown (`advanceLeaves`).
 */
export function showLeaves(
  style: ReturnType<typeof createStyleUniforms>,
  leaves: { share: number; from: number; time: number; reach: number },
  zoom: number,
  dt: number,
): number {
  const was = style.uLeafCards.value.x
  const out = leaves.share > 0 && zoom >= leaves.from * (was > 0.5 ? LEAVES_STAY : 1)
  const step = leaves.time > 0 ? dt / leaves.time : 1
  style.uLeafCards.value.set(out ? Math.min(1, was + step) : Math.max(0, was - step), Math.max(1, leaves.reach))
  return out ? leaves.reach : 0
}

export interface StyleOptions {
  /** Moving light on a submerged Lambert mesh, or weather on a translucent water mark. */
  waterEffect?: WaterEffect
  /** Sway amplitude for plants (world units per unit of height). 0 = static. */
  sway?: number
  /** Scroll the texture over time (water). */
  flowUv?: boolean
  /** Hide ground plants (grass, weeds, blooms) cleanly underneath snow slabs using the exact snow drift field. */
  hideUnderSnow?: boolean
  /**
   * A patch of grass: each vertex has the `root` (attribute vec2: x, z in the patch) its blade stands
   * on. Every blade by itself hides under the snow (with `hideUnderSnow`), on trails and in puddles.
   */
  rooted?: boolean
  /** Petals and leaves on a two-sided Lambert material: the back is lit from the sky as the front is, a little dimmer, and the sun behind them glows through. */
  thin?: boolean
  /** A thing standing outdoors: snow lies on it, rain wets it, lamps light it (see surfaceWeather.ts). Not for characters: theirs is wornWeather.ts. */
  weather?: boolean
  /** How the island's lamps light a thing without `weather` (see lampShade.ts); each pixel by itself unless told otherwise, `false`: not at all. */
  lamps?: LampShade | false
  /** Many small leaves or blades: the soft shadows on them are worked out roughly, their grain is lost among them. */
  roughShade?: boolean
  /** The soft shadows' loops are not written out: slower, for a shader Metal's compiler breaks on otherwise (see `keepingLoops`). */
  shadeLoops?: boolean
  /** A sprite: drawn this much nearer the camera (blocks) than it is, in the same spot of the picture — a glow before what glows, not cut off by the wall behind. */
  nearer?: number
}

const DECLS = `
// how far a corner goes with the wind (a material may say it corner by corner)
#ifndef SWAYS
#define SWAYS 1.0
#endif
uniform float uTime;
uniform float uCurve;
uniform vec3 uCurveCenter;
uniform vec2 uCurveDir;
uniform float uWaterSpeed;
uniform float uWind;
${WIND_GLSL}`

/** What `thin` adds to the fragment shader. */
function thinLight(fragment: string): string {
  return (
    fragment
      // (three turns the normal round on the back; turned round again it is the upward one)
      .replace(
        '#include <normal_fragment_begin>',
        '#include <normal_fragment_begin>\n#ifdef DOUBLE_SIDED\nnormal *= faceDirection;\nnonPerturbedNormal = normal;\n#endif',
      )
      .replace('#include <color_fragment>', '#include <color_fragment>\nif (!gl_FrontFacing) diffuseColor.rgb *= 0.88;')
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        #ifndef THIN
        #define THIN 1.0
        #endif
        #if NUM_DIR_LIGHTS > 0
          float through = pow(clamp(dot(-normalize(vViewPosition), directLight.direction), 0.0, 1.0), 2.0);
          reflectedLight.directDiffuse += diffuseColor.rgb * directLight.color * (THIN * (0.05 + 0.3 * through));
        #endif`,
      )
  )
}

const ROOTED_DECLS = `
attribute vec2 root;
`
/** No blade on a layer plants do not root on (a trail: its edge is ragged as the ground's is) nor in standing water. */
const ROOTED = `
{
  vec2 rootAt = root;
  #ifdef USE_INSTANCING
    rootAt = (instanceMatrix * vec4(root.x, 0.0, root.y, 1.0)).xz;
  #endif
  float stands = 1.0;
  if (fieldsAny(uFieldsBare)) {
    float trail = fieldsOf(groundFields(rootAt), uFieldsBare) + (vNoise(rootAt * 1.3 + 2.7) - 0.5) * 0.42 + (vNoise(rootAt * 4.7) - 0.5) * 0.24;
    stands = 1.0 - smoothstep(0.34, 0.5, trail);
  }
  if (uWetness > 0.0) stands *= 1.0 - smoothstep(puddleLine(), puddleLine() + 0.07, puddleField(rootAt));
  transformed = mix(vec3(root.x, 0.0, root.y), transformed, stands);
}
`

/**
 * Make any three.js material follow the game's look (world curvature, optional sway / flowing UVs).
 * Chains with an existing `onBeforeCompile`. Shadows stay computed on the unbent world, which keeps
 * them glued to the surfaces they fall on.
 */
export function stylize<T extends Material>(uniforms: SceneUniforms, material: T, opts: StyleOptions = {}): T {
  if ((material as { isNodeMaterial?: boolean }).isNodeMaterial) throw new Error('stylize: a node material takes no GLSL, use `render.nodes()`')
  const prev = material.onBeforeCompile
  const prevKey = material.customProgramCacheKey.bind(material)
  const sway = opts.sway ?? 0
  const hideUnderSnow = opts.hideUnderSnow === true
  const rooted = opts.rooted === true
  // both sides of a see-through sheet in one draw: three makes two of it, and works its program out anew for each
  if (!material.depthWrite) material.forceSinglePass = true
  material.onBeforeCompile = (shader, renderer) => {
    prev.call(material, shader, renderer)
    if (material.userData.microBevel) addMicroBevel(shader)
    Object.assign(shader.uniforms, uniforms.style)
    if (hideUnderSnow || rooted) Object.assign(shader.uniforms, uniforms.snow, uniforms.fields)
    if (rooted) Object.assign(shader.uniforms, uniforms.puddle)
    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      '#include <common>\n' + DECLS + (hideUnderSnow || rooted ? SNOW_NOISE_GLSL : '') + (rooted ? PUDDLE_GLSL + ROOTED_DECLS : ''),
    )
    if (hideUnderSnow) {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        if (uSnow > 0.0) {
          vec3 snowBase = vec3(0.0);
          #ifdef USE_INSTANCING
            snowBase = ${rooted ? '(instanceMatrix * vec4(root.x, 0.0, root.y, 1.0)).xyz' : 'instanceMatrix[3].xyz'};
          #endif
          vec2 snowXZ = (modelMatrix * vec4(snowBase, 1.0)).xz;
          float sLine = snowLine();
          // plants sink as the snow gets deeper: their tips still stand out of its thin rim
          float sKeep = 1.0 - smoothstep(sLine, sLine + uSnowEdge * ${SINK}, snowDrift(snowXZ));
          transformed = ${rooted ? 'mix(vec3(root.x, 0.0, root.y), transformed, sKeep)' : 'transformed * sKeep'};
        }`,
      )
    }
    if (rooted) shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + ROOTED)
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
          // (harder as a gust passes over it)
          float k = SWAYS * max(transformed.y, 0.0) * ${sway.toFixed(4)} * uWind * windGain((modelMatrix * vec4(swayBase, 1.0)).xz, ${WIND_DELAY.plants.toFixed(2)});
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
    // a sprite stands where its middle is: that sinks with the world, else a glow far off hangs over its lamp
    shader.vertexShader = shader.vertexShader.replace(
      'vec4 mvPosition = modelViewMatrix[ 3 ];',
      `vec4 mvPosition = modelViewMatrix[ 3 ];
      if (uCurve > 0.0) {
        vec4 cw = modelMatrix[ 3 ];
        float dd = dot(cw.xz - uCurveCenter.xz, uCurveDir);
        cw.y -= uCurve * dd * dd;
        mvPosition = viewMatrix * cw;
      }${opts.nearer ? `\n      mvPosition.xyz -= normalize(mvPosition.xyz) * ${opts.nearer.toFixed(3)};` : ''}`,
    )
    // lit materials take the island's bounced light (see gi/IrradianceVolume)
    if (shader.fragmentShader.includes('#include <lights_fragment_begin>') && shader.vertexShader.includes('#include <project_vertex>')) {
      Object.assign(shader.uniforms, uniforms.gi)
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\n' + GI_VERTEX_DECLS)
        .replace('#include <project_vertex>', '#include <project_vertex>\n' + GI_VERTEX)
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\n' + GI_FRAGMENT_DECLS)
        .replace('#include <lights_fragment_begin>', () => GI_FRAGMENT)
      // (what is in the water keeps the light of the pond)
      if (opts.lamps !== false && !opts.weather && !opts.waterEffect) withLamps(uniforms, shader, opts.lamps ?? 'pixel')
    }
    if (opts.thin) shader.fragmentShader = thinLight(shader.fragmentShader)
    if (opts.roughShade) shader.fragmentShader = roughly(shader.fragmentShader)
    if (opts.shadeLoops) shader.fragmentShader = keepingLoops(shader.fragmentShader)
    if (opts.waterEffect) {
      applyWaterLight(uniforms, shader, opts.waterEffect)
    }
    if (opts.flowUv) {
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\n' + DECLS)
        .replace('fract(vMapUv)', 'fract(vMapUv + vec2(uTime * 0.045, uTime * 0.03) * uWaterSpeed)')
    }
  }
  material.customProgramCacheKey = () =>
    `${prevKey()}|style:${material.userData.microBevel ? 1 : 0}:${sway}:${opts.flowUv ? 1 : 0}:${hideUnderSnow ? 1 : 0}:${rooted ? 1 : 0}${opts.thin ? ':thin' : ''}${opts.roughShade ? ':rough' : ''}${opts.shadeLoops ? ':loops' : ''}${opts.lamps === undefined ? '' : `:lamps-${opts.lamps}`}${opts.nearer ? `:near${opts.nearer}` : ''}:gi${typeof opts.waterEffect === 'object' ? 'swimmer' : (opts.waterEffect ?? '')}`
  material.needsUpdate = true
  return opts.weather ? withWeather(uniforms, material) : material
}
