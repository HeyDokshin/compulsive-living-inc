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
 * and what grows in the lawn, which take nothing else of this (lampShade.ts): the snow and the water on people are
 * their own (wornWeather.ts).
 *
 * Wraps a lit material that is already `stylize`d (it reads the world position of the bounced light).
 * A material may define `SNOW_CAP_HEIGHT` (a GLSL float in its fragment shader: how high up the thing a point is,
 * 0…1): its snow then lies as a cap on its top instead of on every face that looks up.
 * One may define `SNOW_FACES_UP` instead (−1…1: how far up the thing looks round about a point): its snow then lies
 * by that, in one soft sheet over all its small faces (a crown: see models/leafShader.ts).
 * One may define `SNOW_STAYS` besides (0…1): the share of the snow left lying at a point (swept boards: at their edges).
 * A material with a fine relief of its own says what its surface is without it: `SNOW_LIES_ON` (a normal in view space;
 * by default the one of the corners).
 * Snow knocked off a thing (snowShed.ts) is gone from the whole of it: the shader knows where each thing stands.
 */

/** A place under a roof: from (x0, z0) to (x1, z1), below `top`. */
export interface DryPlace {
  x0: number
  z0: number
  x1: number
  z1: number
  top: number
}
/** Nothing falls on what is in that place (null: there is none). */
export function keepDry(uniforms: SceneUniforms, place: DryPlace | null): void {
  const { uDryPlace, uDryTop } = uniforms.weather
  if (place) uDryPlace.value.set(place.x0, place.z0, place.x1, place.z1)
  else uDryPlace.value.set(1, 1, 0, 0)
  uDryTop.value = place?.top ?? 0
}

/** Lamps that light the island at once (the nearest and brightest, see `LampList.choose`). */
export const MAX_LAMPS = 4

export const createWeatherUniforms = () => ({
  /** 1 while the island is drawn; rooms, icons and other pictures stay dry. */
  uHasWaterHeight: { value: 0 },
  uWaterHeight: { value: null as DataTexture | null },
  uWeatherOn: { value: 0 },
  /** How much is drawn: 0 snow and wet shade, 1 and the sheen, 2 and eaves that keep things dry. */
  uWeatherDetail: { value: 2 },
  /** How thick snow lies on things at full cover (0…1), and its colour (linear). */
  uThingSnow: { value: 1 },
  uThingSnowColor: { value: [0.84, 0.925, 1.0] as [number, number, number] },
  /** Where snow was knocked off things (snowShed.ts: x, z, radius, when), and how long till it lies again (s). */
  uSnowShed: { value: createSnowShed() },
  uSnowBack: { value: 240 },
  /** Under a roof of glass: x, z from … to, and up to what height neither snow nor rain falls (`keepDry`). */
  uDryPlace: { value: new Vector4(1, 1, 0, 0) },
  uDryTop: { value: 0 },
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
if (uLampCount > 0 || uLampGrid.w > 0.5) {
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
 * Light of the lamps on a spot: `world` position and normal, `wet` 0…1 (a wet spot mirrors the lamp), and how
 * sharply: the `power` of the highlight (standing water draws the lamp itself, soaked ground a broad sheen).
 * For after `lights_fragment_end`; Lambert materials drop `directSpecular`, so all goes into `directDiffuse`.
 */
export const lampLight = (world: string, normal: string, wet: string, power = '60.0') =>
  lampsOver(
    world,
    normal,
    (color) => `reflectedLight.directDiffuse += diffuseColor.rgb * ${color} * (lampFade * lampFace);
        vec3 lampH = normalize(lampL + lampV);
        reflectedLight.directDiffuse += ${color} * (lampFade * wetHighlight(dot(lampN, lampH), ${power}, wetVariance) * ${wet});`,
    `vec3 lampV = normalize(cameraPosition - ${world});`,
  )

/**
 * How snow lies on things, for the GLSL and the nodes (nodes/surfaceWeather.ts) alike. `thick`: how thick it looks where its
 * edge is torn, `lumps`: how lumpy it lies (blocks), `bulge`: how far it bulges over a bend, `grain`: how rough it is; `torn`:
 * how far its torn edge may reach out (its most, as `within` takes it); `fall`: it slides off over this long (s); `shoulders`:
 * how much farther down than on a plain thing it lies on a crown.
 */
export const SNOW_ON_THINGS = { thick: 0.22, lumps: 0.05, bulge: 0.9, grain: 0.06, torn: 0.39, fall: 0.35, shoulders: 0.3 } as const

/** The snow of a thing: where it begins to lie by how far up a face looks (−1…1), and what was knocked off it. */
const SNOW_LIES = `
uniform vec4 uSnowShed[${SNOW_SHED_SPOTS}];
uniform float uSnowBack;
#define SNOW_SHED_FALL ${SNOW_ON_THINGS.fall}
#define SNOW_SHOULDERS ${SNOW_ON_THINGS.shoulders}
float snowFrom() { return mix(1.02, 0.6, min(1.0, uSnow * uThingSnow)); }
// knocked off (a shaken tree, a bush walked through): bare for a while, then it gathers again
float snowLeft(vec2 stands) {
  float left = 1.0;
  for (int i = 0; i < ${SNOW_SHED_SPOTS}; i++) {
    vec4 shed = uSnowShed[i];
    // (they are taken in turn: behind one never used there is none)
    if (shed.z <= 0.0) break;
    float age = (uTime - shed.w) / uSnowBack;
    if (age >= 0.0 && age < 1.0)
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
uniform vec4 uDryPlace;
uniform float uDryTop;
${SNOW_LIES}
// where the thing itself stands (x, z): its snow comes off as one, not by where each point of it is
flat varying vec2 vThingAt;
uniform float uThingWet;
uniform float uWetSheen;
uniform vec3 uPuddleSky;
#define SNOW_THICK ${SNOW_ON_THINGS.thick}
#define SNOW_LUMPS ${SNOW_ON_THINGS.lumps}
#define SNOW_BULGE ${SNOW_ON_THINGS.bulge}
#define SNOW_GRAIN ${SNOW_ON_THINGS.grain}
#define TORN_MOST ${SNOW_ON_THINGS.torn}
float twHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
// the noise less a half, and its slope
vec3 twNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f), du = 6.0 * f * (1.0 - f);
  float a = twHash(i), b = twHash(i + vec2(1.0, 0.0)), c = twHash(i + vec2(0.0, 1.0)), d = twHash(i + vec2(1.0, 1.0));
  float k = a - b - c + d;
  return vec3(a + (b - a) * u.x + (c - a) * u.y + k * u.x * u.y - 0.5, du * (vec2(b - a, c - a) + k * u.yx));
}
`

/** Before the lights: the surface's own colour. */
const COVER = `
#ifndef SNOW_LIES_ON
#define SNOW_LIES_ON nonPerturbedNormal
#endif
float thingWet = 0.0;
// how much of the spot is under snow, for what is drawn over the lit colour (a dye)
float thingSnow = 0.0;
#define THING_SNOW thingSnow
vec3 thingUp = vec3(0.0, 1.0, 0.0);
if (uWeatherOn > 0.5) {
  thingUp = inverseTransformDirection(normal, viewMatrix);
  if (uSnow > 0.0 || uWetness > 0.0) {
    // under eaves and in doorways neither falls
    float open = 1.0;
    if (uGIOn > 0.5 && uWeatherDetail > 1.5) open = smoothstep(0.2, 0.55, texture(uGIA, (vGIWorld + vec3(0.0, uGIBias, 0.0) - uGIOrigin) * uGIScale).a);
    if (vGIWorld.y < uDryTop && all(greaterThan(vGIWorld.xz, uDryPlace.xy)) && all(lessThan(vGIWorld.xz, uDryPlace.zw))) open = 0.0;
    thingWet = uWetness * open;
    diffuseColor.rgb *= 1.0 - uThingWet * thingWet * (0.6 + 0.4 * max(thingUp.y, 0.0));
    float from = snowFrom();
    // by the shape of the thing, not by the threads, grain and joints drawn on it: those tear the snow to dots
    vec3 lies = inverseTransformDirection(SNOW_LIES_ON, viewMatrix);
    float snowUp = lies.y, edge = 0.1, tear = 1.0;
    #ifdef SNOW_FACES_UP
      // (in one sheet, its rim hardly torn, and reaching down the shoulders; softer, for how high a crown is there
      // is told by its corners, and a sharper edge would show the triangles between them)
      snowUp = mix(lies.y, SNOW_FACES_UP, 0.8) + SNOW_SHOULDERS;
      tear = 0.45;
      edge = 0.17;
    #endif
    #ifdef SNOW_CAP_HEIGHT
      // a thing whose faces look every way (a bush of leaves): the snow lies on its top as a cap, by how high up it
      // a point is (the define: 0 at its foot … 1 at its top), not on each leaf by itself
      snowUp = mix(lies.y, (SNOW_CAP_HEIGHT) * 2.0 - 0.45, 0.75);
    #endif
    float there = smoothstep(0.0, 0.12, uSnow) * open * snowLeft(vThingAt);
    #ifdef SNOW_STAYS
      there *= SNOW_STAYS;
    #endif
    vec2 grainAt = vGIWorld.xz * 38.0 + vGIWorld.y * 30.0;
    float grainPx = max(length(dFdx(grainAt)), length(dFdy(grainAt)));
    // No snow here, nor its shade, however its edge is torn: a wall, the underside of a leaf, anything in the rain. In a
    // wood most of what is drawn is that, leaf over leaf.
    if (there > 0.0 && snowUp + TORN_MOST * tear - from - 0.04 > -0.22) {
      // how its edge is torn, and which way that rises (worked out: taken from the neighbouring pixels, which come in
      // squares of four, a rim is a row of dots)
      vec3 torn = twNoise(vGIWorld.xz * 2.3 + vGIWorld.y * 1.7) * vec3(0.3, vec2(0.3 * 2.3));
      vec3 torn2 = twNoise(vGIWorld.xz * 8.1 + vGIWorld.y * 5.0) * vec3(0.22, vec2(0.22 * 8.1));
      float ragged = (torn.x + torn2.x) * tear;
      vec3 rises = tear * vec3(torn.y + torn2.y, dot(torn.yz, vec2(1.7 / 2.3)) + dot(torn2.yz, vec2(5.0 / 8.1)), torn.z + torn2.z);
      // how far within its edge a spot is (below 0: outside it). The edge is not sharp: on a thing of many small faces (a
      // bush, a crown) each face is dusted by how far it looks up, and the noise carries the snow's edge across them; a
      // sharp one whitens whole faces — a heap of white shards
      float within = snowUp + ragged * 1.5 - from - 0.04;
      float cap = smoothstep(-edge, edge, within) * there;
      // what it lies on is not seen in the light on it
      vec3 snowN = lies;
      if (uWeatherDetail > 0.5) {
        // it has a thickness: its rim is rounded, catching the light on one side and shading on the other. Where it ends
        // for the thing bends away under it, it hangs over that way; where its edge is torn, it slopes to the tear.
        float rim = 1.0 - smoothstep(-0.05, 0.34, within);
        vec3 slope = rises * (SNOW_LUMPS + SNOW_THICK * rim);
        // close up it is grainy
        float grainSeen = cap * (1.0 - smoothstep(0.25, 0.8, grainPx));
        if (grainSeen > 0.0) {
          vec3 grain = twNoise(grainAt);
          slope += vec3(grain.y, (grain.y + grain.z) * 0.8, grain.z) * (SNOW_GRAIN * grainSeen);
        }
        snowN = normalize(lies - (slope - lies * dot(slope, lies)) + vec3(lies.x, 0.0, lies.z) * (SNOW_BULGE * rim));
        // and it shades what is right under its edge
        diffuseColor.rgb *= 1.0 - 0.25 * there * smoothstep(-0.22, -0.06, within) * (1.0 - cap);
      }
      normal = normalize(mix(normal, (viewMatrix * vec4(snowN, 0.0)).xyz, smoothstep(0.0, 0.6, cap)));
      #ifdef SNOW_CAP_HEIGHT
        // and the cap is one soft heap: lit as snow lying level, not as the leaves under it
        normal = normalize(mix(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), cap * 0.8));
      #endif
      thingUp = inverseTransformDirection(normal, viewMatrix);
      // bluer where it is thin
      diffuseColor.rgb = mix(diffuseColor.rgb, uThingSnowColor * mix(vec3(0.82, 0.89, 1.0), vec3(1.0), cap), cap * 0.96);
      thingWet *= 1.0 - cap;
      thingSnow = cap;
    }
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
    // (one of nodes is told: nodes/material.ts; an unlit one takes no weather)
    if ((m as { isNodeMaterial?: boolean }).isNodeMaterial) {
      if ('weather' in m) m.weather = true
    } else {
      m.onBeforeCompile = base.onBeforeCompile
      m.customProgramCacheKey = base.customProgramCacheKey
      withWeather(uniforms, m)
    }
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
