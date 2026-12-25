import type { SceneUniforms } from './SceneUniforms'
import { LIQUID_INSET } from '../world/mesher/mesher'
import { CAUSTIC_GLSL } from './waterLight'
import { NOISE_TEXTURE_GLSL } from './ground/noise'
import { HORIZON_GLSL } from './lampHorizon'
import { Vector4, type Material, type DataTexture } from 'three'
import { CELL_LAMPS, GRID_LAMPS } from './lampGrid'
import { createSnowShed, SNOW_SHED_BARE, SNOW_SHED_SPOTS } from './snowShed'

/**
 * The weather on things standing outdoors (houses, trees, rocks, furniture): snow on what faces up,
 * wet surfaces darker with a sheen of the sun and the sky, and the warm light of lamps near them.
 * The ground has its own snow and puddles (terrainMaterial.ts) and shares the lamps; so do people, animals
 * and what grows in the lawn, which take nothing else of this (lampShade.ts).
 *
 * Wraps a lit material that is already `stylize`d (it reads the world position of the bounced light).
 * A material may define `SNOW_CAP_HEIGHT` (a GLSL float in its fragment shader: how high up the thing a point is,
 * 0…1): its snow then lies as a cap on its top instead of on every face that looks up.
 * One may define `SNOW_FACES_UP` instead (−1…1: how far up the thing looks round about a point): its snow then lies
 * by that, in one soft sheet over all its small faces (a crown: see models/leafShader.ts).
 * Snow knocked off a thing (snowShed.ts) is gone from the whole of it: the shader knows where each thing stands.
 */

/** Lamps that light the island at once (the nearest and brightest, see `LampList.choose`). */
export const MAX_LAMPS = 4

export const createWeatherUniforms = () => ({
  /** 1 while the island is drawn; rooms, icons and other pictures stay dry. */
  uHasWaterHeight: { value: 0 },
  uWaterHeight: { value: null as DataTexture | null },
  uWeatherOn: { value: 0 },
  /** How much is drawn: 0 snow and wet shade, 1 and the sheen and the lamps, 2 and eaves that keep things dry. */
  uWeatherDetail: { value: 2 },
  /** How thick snow lies on things at full cover (0…1), and its colour (linear). */
  uThingSnow: { value: 1 },
  uThingSnowColor: { value: [0.84, 0.925, 1.0] as [number, number, number] },
  /** Where snow was knocked off things (snowShed.ts: x, z, radius, when), and how long till it lies again (s). */
  uSnowShed: { value: createSnowShed() },
  uSnowBack: { value: 240 },
  /** Wet things: how much darker, and how strong their sheen is. */
  uThingWet: { value: 0.3 },
  uWetSpecularAA: { value: 0 },
  uWetSheen: { value: 0.5 },
  /** The sky wet things mirror (linear). */
  uPuddleSky: { value: [0.6, 0.75, 0.85] as [number, number, number] },
  /** Lamps: x, y, z and reach; colour × brightness. */
  uLampHorizon: { value: null as DataTexture | null },
  uLampOcclusion: { value: 0 },
  uLampCount: { value: 0 },
  uLampAt: { value: new Float32Array(MAX_LAMPS * 4) as Float32Array<ArrayBufferLike> },
  uLampColor: { value: new Float32Array(MAX_LAMPS * 3) as Float32Array<ArrayBufferLike> },
  /** Lamps listed by cells of ground (`LampCells`): the lists, the lamps, and the grid's corner x, z, 1 / its span and the way (0 the four above, 1 all, 2 by cells). */
  uLampCells: { value: null as DataTexture | null },
  uLampData: { value: null as DataTexture | null },
  uLampGrid: { value: new Vector4() },
  uLampGridCount: { value: 0 },
})

/** What the light of lamps reads, in a vertex or a fragment shader. (The mark says it is there: see `lampShade.ts`.) */
export const LAMP_UNIFORMS = `
#define LAMPS_DECLARED
uniform float uWeatherDetail;
${HORIZON_GLSL}
uniform int uLampCount;
uniform vec4 uLampAt[${MAX_LAMPS}];
uniform vec3 uLampColor[${MAX_LAMPS}];
uniform highp sampler2D uLampCells;
uniform highp sampler2D uLampData;
uniform vec4 uLampGrid;
uniform int uLampGridCount;
`

export const LAMP_DECLS = `
${LAMP_UNIFORMS}
uniform float uWetSpecularAA;
// Evaluate derivatives before any per-pixel wetness or lamp branches.
// A one-pixel box has variance 1/12. Bound the widening at hard creases.
float wetNormalVariance(vec3 n) {
  if (uWetSpecularAA <= 0.0) return 0.0;
  vec3 dx = dFdx(n), dy = dFdy(n);
  return min(0.012, (dot(dx,dx) + dot(dy,dy)) / 12.0) * uWetSpecularAA;
}
float wetHighlight(float nh, float power, float variance) {
  float filtered = power / (1.0 + power * variance);
  // Integral of cos^p over the hemisphere is 2*pi/(p+1).
  return pow(clamp(nh,0.0,1.0), filtered) * ((filtered+1.0)/(power+1.0));
}
`

/**
 * Every lamp that reaches a spot: `world` position and `normal`. `lit(color)` is what one lamp does: a statement
 * that may read `lampFade` (how much of it comes), `lampFace` (how much the spot looks to it) and `lampL`, the way to it.
 */
export const lampsOver = (world: string, normal: string, lit: (color: string) => string, setup = '') => {
  /** One lamp's light: `at` = x, y, z, reach; `visible` may read `lampD`, the way to the lamp. */
  const one = (at: string, color: string, visible: string) => `{
      vec3 lampD = ${at}.xyz - ${world};
      float lampR = length(lampD);
      float lampFade = max(0.0, 1.0 - lampR / ${at}.w);
      if (lampFade > 0.0) {
        lampFade *= lampFade * ${visible};
        vec3 lampL = lampD / max(lampR, 1e-3);
        float lampFace = 0.25 + 0.75 * max(0.0, dot(lampN, lampL));
        ${lit(color)}
      }
    }`
  /** A lamp out of the texture of lamps; the first few also have their shadows of houses (the horizon). */
  const listed = (id: string) => `
      vec4 lampAt = texelFetch(uLampData, ivec2(${id}, 0), 0);
      vec3 lampColor = texelFetch(uLampData, ivec2(${id}, 1), 0).rgb;
      ${one('lampAt', 'lampColor', `(${id} < uLampCount ? outdoorVisibility(lampD, lampAt.w, ${id}) : 1.0)`)}`
  return `
if (uWeatherDetail > 0.5) {
  vec3 lampN = ${normal};
  ${setup}
  if (uLampGrid.w < 0.5) {
    // the few lamps that matter most where the camera looks
    for (int i = 0; i < ${MAX_LAMPS}; i++) {
      if (i >= uLampCount) break;
      ${one('uLampAt[i]', 'uLampColor[i]', 'outdoorVisibility(lampD, uLampAt[i].w, i)')}
    }
  } else if (uLampGrid.w < 1.5) {
    // every lamp, for every pixel (the yardstick the cells are measured against)
    for (int i = 0; i < ${GRID_LAMPS}; i++) {
      if (i >= uLampGridCount) break;
      ${listed('i')}
    }
  } else {
    // the lamps that reach this pixel's cell of ground
    vec4 lampCell = texture2D(uLampCells, (${world}.xz - uLampGrid.xy) * uLampGrid.z) * 255.0;
    for (int s = 0; s < ${CELL_LAMPS}; s++) {
      int lampId = int(lampCell[s] + 0.5) - 1;
      if (lampId < 0) break;
      ${listed('lampId')}
    }
  }
}
`
}

/**
 * Light of the lamps on a spot: `world` position and normal, `wet` 0…1 (a wet spot mirrors the lamp).
 * For after `lights_fragment_end`; Lambert materials drop `directSpecular`, so all goes into `directDiffuse`.
 */
export const lampLight = (world: string, normal: string, wet: string) =>
  lampsOver(
    world,
    normal,
    (color) => `reflectedLight.directDiffuse += diffuseColor.rgb * ${color} * (lampFade * lampFace);
        vec3 lampH = normalize(lampL + lampV);
        reflectedLight.directDiffuse += ${color} * (lampFade * wetHighlight(dot(lampN, lampH), 60.0, wetVariance) * ${wet});`,
    `vec3 lampV = normalize(cameraPosition - ${world});`,
  )

/** The snow of a thing: where it begins to lie by how far up a face looks (−1…1), and what was knocked off it. */
const SNOW_LIES = `
uniform vec4 uSnowShed[${SNOW_SHED_SPOTS}];
uniform float uSnowBack;
// (it slides off over this long, s)
#define SNOW_SHED_FALL 0.35
// how much farther down than on a plain thing snow lies on a crown
#define SNOW_SHOULDERS 0.3
float snowFrom() { return mix(1.02, 0.6, min(1.0, uSnow * uThingSnow)); }
// knocked off (a shaken tree, a bush walked through): bare for a while, then it gathers again
float snowLeft(vec2 stands) {
  float left = 1.0;
  for (int i = 0; i < ${SNOW_SHED_SPOTS}; i++) {
    vec4 shed = uSnowShed[i];
    float age = (uTime - shed.w) / uSnowBack;
    if (shed.z > 0.0 && age >= 0.0 && age < 1.0)
      left *= 1.0 - step(distance(stands, shed.xy), shed.z) * (1.0 - smoothstep(${SNOW_SHED_BARE.toFixed(2)}, 1.0, age)) * smoothstep(0.0, 1.0, (uTime - shed.w) / SNOW_SHED_FALL);
  }
  return left;
}
`

/** For a vertex shader (with `uTime`): how much snow (0…1) lies on a point facing `up`, of a thing standing at `stands`. */
export const SNOW_LIES_GLSL = `
uniform float uWeatherOn;
uniform float uSnow;
uniform float uThingSnow;
${SNOW_LIES}
float snowLies(float up, vec2 stands) {
  float from = snowFrom();
  return smoothstep(from - SNOW_SHOULDERS - 0.24, from - SNOW_SHOULDERS + 0.1, up) * smoothstep(0.0, 0.12, uSnow) * snowLeft(stands);
}
`

const DECLS = `
${LAMP_DECLS}
uniform float uWeatherOn;
uniform sampler2D uWaterHeight;
uniform float uHasWaterHeight;
uniform float uCaustics,uCausticScale,uCausticFade,uIce,uRain,uTime;
${NOISE_TEXTURE_GLSL}
${CAUSTIC_GLSL}
uniform float uSnow;
uniform float uWetness;
uniform float uThingSnow;
uniform vec3 uThingSnowColor;
${SNOW_LIES}
// where the thing itself stands (x, z): its snow comes off as one, not by where each point of it is
flat varying vec2 vThingAt;
uniform float uThingWet;
uniform float uWetSheen;
uniform vec3 uPuddleSky;
// how thick snow on things looks at its rim (blocks)
#define SNOW_THICK 0.035
float twHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float twNoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(twHash(i), twHash(i + vec2(1.0, 0.0)), f.x), mix(twHash(i + vec2(0.0, 1.0)), twHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
`

/** Before the lights: the surface's own colour. */
const COVER = `
float thingWet = 0.0;
vec3 thingUp = vec3(0.0, 1.0, 0.0);
if (uWeatherOn > 0.5) {
  thingUp = inverseTransformDirection(normal, viewMatrix);
  if (uSnow > 0.0 || uWetness > 0.0) {
    // under eaves and in doorways neither falls
    float open = 1.0;
    if (uGIOn > 0.5 && uWeatherDetail > 1.5) open = smoothstep(0.2, 0.55, texture(uGIA, (vGIWorld + vec3(0.0, uGIBias, 0.0) - uGIOrigin) * uGIScale).a);
    thingWet = uWetness * open;
    diffuseColor.rgb *= 1.0 - uThingWet * thingWet * (0.6 + 0.4 * max(thingUp.y, 0.0));
    float ragged = (twNoise(vGIWorld.xz * 2.3 + vGIWorld.y * 1.7) - 0.5) * 0.3 + (twNoise(vGIWorld.xz * 8.1 + vGIWorld.y * 5.0) - 0.5) * 0.22;
    float from = snowFrom();
    // a wide rim: on a thing of many small faces (a bush, a crown) each face is dusted by how far it looks up,
    // and the noise carries the snow's edge across them; a narrow one whitens whole faces — a heap of white shards
    // (by the shape of the thing, not by the threads and grain drawn on it: those tear the snow to dots)
    float snowUp = mix(thingUp.y, inverseTransformDirection(nonPerturbedNormal, viewMatrix).y, 0.85);
    #ifdef SNOW_FACES_UP
      // (in one sheet, its rim hardly torn, and reaching down the shoulders)
      snowUp = mix(thingUp.y, SNOW_FACES_UP, 0.8) + SNOW_SHOULDERS;
      ragged *= 0.45;
    #endif
    #ifdef SNOW_CAP_HEIGHT
      // a thing whose faces look every way (a bush of leaves): the snow lies on its top as a cap, by how high up it
      // a point is (the define: 0 at its foot … 1 at its top), not on each leaf by itself
      snowUp = mix(thingUp.y, (SNOW_CAP_HEIGHT) * 2.0 - 0.45, 0.75);
    #endif
    float cap = smoothstep(from - 0.14, from + 0.24, snowUp + ragged * 1.5) * smoothstep(0.0, 0.12, uSnow) * open;
    cap *= snowLeft(vThingAt);
    // it has a thickness: its rim is rounded, catching the light on one side and shading on the other
    if (uWeatherDetail > 0.5) {
      vec3 capX = dFdx(-vViewPosition), capY = dFdy(-vViewPosition);
      vec3 capR = cross(capY, normal), capU = cross(normal, capX);
      float capDet = dot(capX, capR);
      vec2 rise = vec2(dFdx(cap), dFdy(cap)) * SNOW_THICK;
      normal = normalize(abs(capDet) * normal - sign(capDet) * (rise.x * capR + rise.y * capU));
    }
    #ifdef SNOW_CAP_HEIGHT
      // and the cap is one soft heap: lit as snow lying level, not as the leaves under it
      normal = normalize(mix(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), cap * 0.8));
    #endif
    // bluer where it is thin
    diffuseColor.rgb = mix(diffuseColor.rgb, uThingSnowColor * mix(vec3(0.82, 0.89, 1.0), vec3(1.0), cap), cap * 0.96);
    thingWet *= 1.0 - cap;
  }
}
`

/** After the lights: the sheen of what is wet, and the lamps. */
const SHEEN = `
float wetVariance = wetNormalVariance(normal);
if (uWeatherOn > 0.5) {
  // Object positions and the bed share island coordinates. Do not let the sampler
  // repeat the last wet column outside the island or bleed across a dry bank.
  if(uHasWaterHeight>0.5 && causticSun()>0.0 && thingUp.y>0.0){
    ivec2 cell=ivec2(floor(vGIWorld.xz));
    if(all(greaterThanEqual(cell,ivec2(0))) && all(lessThan(cell,textureSize(uWaterHeight,0)))){
      float top=texelFetch(uWaterHeight,cell,0).r*255.0;
      float depth=top-${LIQUID_INSET.toFixed(3)}-vGIWorld.y;
      if(top>0.0 && depth>0.0){
        float focus=caustic(causticUV(vGIWorld.xz),uTime);
        reflectedLight.directDiffuse *= 1.0+focus*causticSun()*exp(-depth*uCausticFade)
          *smoothstep(0.,0.12,depth)*smoothstep(0.,0.7,thingUp.y);
        thingWet=0.0;
      }
    }
  }
  if (thingWet > 0.0 && uWeatherDetail > 0.5) {
    vec3 thingEye = normalize(vViewPosition);
    #if NUM_DIR_LIGHTS > 0
      float thingSpec = wetHighlight(dot(normal, normalize(directLight.direction + thingEye)), 36.0, wetVariance);
      reflectedLight.directDiffuse += directLight.color * (thingSpec * thingWet * uWetSheen * 0.3);
    #endif
    float thingFres = pow(1.0 - clamp(dot(normal, thingEye), 0.0, 1.0), 3.0);
    reflectedLight.indirectDiffuse += uPuddleSky * (thingFres * max(0.0, 0.4 + 0.6 * thingUp.y) * thingWet * uWetSheen * 0.4);
  }
  ${lampLight('vGIWorld', 'thingUp', '(thingWet * uWetSheen)')}
}
`

/** Add the weather to a stylized lit material, in place. */
export function withWeather<T extends Material>(uniforms: SceneUniforms, material: T): T {
  const prev = material.onBeforeCompile
  const prevKey = material.customProgramCacheKey.bind(material)
  material.onBeforeCompile = (shader, renderer) => {
    prev.call(material, shader, renderer)
    Object.assign(shader.uniforms, uniforms.gi, uniforms.weather, uniforms.waterLight, uniforms.noise, {
      uSnow: uniforms.snow.uSnow,
      uWetness: uniforms.puddle.uWetness,
    })
    const lightSetup = shader.fragmentShader.includes('#include <lights_physical_fragment>')
      ? '#include <lights_physical_fragment>'
      : '#include <lights_lambert_fragment>'
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nflat varying vec2 vThingAt;').replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      #ifdef USE_INSTANCING
        vThingAt = (modelMatrix * instanceMatrix[3]).xz;
      #else
        vThingAt = modelMatrix[3].xz;
      #endif`,
    )
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + DECLS)
      .replace(lightSetup, COVER + lightSetup)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + SHEEN)
  }
  material.customProgramCacheKey = () => `${prevKey()}|weather`
  return material
}

const twins = new WeakMap<Material, Material>()

/** The same material out in the weather: a copy of it, one for all (characters and things in hand use the dry one). */
export function weathered(uniforms: SceneUniforms, base: Material): Material {
  let m = twins.get(base)
  if (!m) {
    m = base.clone()
    m.onBeforeCompile = base.onBeforeCompile
    m.customProgramCacheKey = base.customProgramCacheKey
    withWeather(uniforms, m)
    twins.set(base, m)
  }
  return m
}

/** Dispose the weathered clone created for `base`, if any. */
export function disposeWeathered(base: Material): void {
  const m = twins.get(base)
  if (!m) return
  m.dispose()
  twins.delete(base)
}
