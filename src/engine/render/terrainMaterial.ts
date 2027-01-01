import type { SceneUniforms } from './SceneUniforms'
import { FILM_END } from '../world/land/landParams'
import { WATER_OPTICS_GLSL } from './WaterOptics'
import { LOCAL_WAVE_GLSL } from './LocalWaterWaves'
import { WATER_FIELD_GLSL, MENISCUS_GLSL } from './waterField'
import { SWELL_GLSL } from './waterLight'
import { DoubleSide, MeshLambertMaterial, MeshStandardMaterial, ShaderChunk, Vector2, Vector3, Vector4, type DataArrayTexture } from 'three'
import { SNOW_NOISE_GLSL } from './snowCover'
import { GROUND_BLEND, GROUND_BORDER, GROUND_LITTER } from './ground/blend'
import { GROUND_CLIFF } from './ground/cliff'
import { GROUND_DECLS, MAX_SLOTS } from './ground/decls'
import { GROUND_LIGHTS, GROUND_NORMALS } from './ground/lights'
import { NOISE_TEXTURE_GLSL } from './ground/noise'
import { GROUND_SNOW, GROUND_SNOW_LIE } from './ground/snow'
import { GROUND_FROST, GROUND_PUDDLES, GROUND_SHORE } from './ground/wet'
import { stylize } from './style'
import { GLINTS_GLSL, RAIN_RINGS_GLSL } from './waterSparks'
import { reflections, WATER_TRACE } from './WaterHistory'
import { WIND_DELAY, WIND_GLSL } from './wind'

/**
 * Materials of the rounded island (no pixel textures):
 * - ground: vertex colors (block colors, lawn patches, crease shade) and, close up, the light and
 *   shade of procedural materials (grass blades, rock, sand…) mapped from three sides in world
 *   space from a detail atlas; mipmaps fade it out with distance;
 * - water: a soft color with moving glints and lighter edges, all in the shader.
 */

/** The ground's own uniforms; what it shares with the snow, the puddles, the water and the weather are the same objects as theirs. */
export const createTerrainUniforms = (uniforms: Pick<SceneUniforms, 'snow' | 'fields' | 'puddle' | 'waterLight' | 'weather' | 'waterOptics'>) => ({
  uWaterCapture: uniforms.waterOptics.uWaterCapture,
  /** The materials, a layer per slot: color (about the average) and height; normals and openness, if on (see TerrainDetail). */
  uDetailAtlas: { value: null as DataArrayTexture | null },
  uDetailNormals: { value: null as DataArrayTexture | null },
  uDetailNormalsOn: { value: 0 },
  /** How far borders between materials follow their heights; broad damper and drier stretches (0…1). */
  uEdgeHeight: { value: 0.4 },
  uMacro: { value: 0.6 },
  /** Slots of the mud in and round puddles and of the snow's crust (-1: none). */
  uMudSlot: { value: -1 },
  uCrustSlot: { value: -1 },
  /** How strongly material detail shows (0…1). */
  uDetailStrength: { value: 0.75 },
  /** Material tiles per block. */
  uDetailScale: { value: 0.5 },
  /** Finer second layer: amount and scale; gradient scale (sharper mips); contrast. */
  uDetailFine: { value: 0.6 },
  uDetailFineScale: { value: 3.3 },
  uDetailSharp: { value: 0.6 },
  uDetailContrast: { value: 1.35 },
  /** Linear colors of the water (deep and shallow parts of the swell). */
  uWaterDeep: { value: [0.09, 0.42, 0.62] as [number, number, number] },
  uWaterShallow: { value: [0.3, 0.75, 0.82] as [number, number, number] },
  /** Per detail slot: first variant slot and how many (see DetailPlan). */
  uVariants: { value: new Float32Array(MAX_SLOTS * 2) as Float32Array<ArrayBufferLike> },
  /** Per variant slot: tint (linear rgb) and share of the ground. */
  uVariantLooks: { value: new Float32Array(MAX_SLOTS * 4) as Float32Array<ArrayBufferLike> },
  /** Patches across a block (smaller = larger patches), and how strongly their tint shows. */
  uVarietyScale: { value: 0.06 },
  uVarietyTint: { value: 1 },
  uVarietySoft: { value: 0.24 },
  /** Season cover (0…1): snow lying on what faces up, ice on the water from the banks; their colors (linear). */
  uSnow: uniforms.snow.uSnow,
  uSnowColor: { value: [0.9, 0.92, 0.96] as [number, number, number] },
  /** How little of the sky's blue its shade takes (0…1). */
  uSnowNeutral: { value: 0.6 },
  /** Snow lies in slabs this thick (blocks) where it is deep, with a rounded rim this soft (in drift units); contact rim shadow & glints. */
  uSnowDepth: uniforms.snow.uSnowDepth,
  uSnowEdge: uniforms.snow.uSnowEdge,
  uSnowRimShadow: { value: 0.36 },
  /** How wide that shadow is (blocks). */
  uSnowRim: { value: 0.22 },
  uSnowGlint: { value: 2.2 },
  /** How far the thin rim of the snow breaks up over the ground's relief (0 = a smooth line). */
  uSnowBreak: { value: 1 },
  /** How high its wind-blown ripples and drifts stand (shading only). */
  uSnowRelief: { value: 1 },
  /** The season's colour over lawns and soil (linear; white: none). */
  uLawnTint: { value: [1, 1, 1] as [number, number, number] },
  /** How far a bank leans out per block down (as its mesh does). */
  uBankLean: { value: 0.17 },
  /** The rounded lip the snow ends in: how wide, how high (blocks); how far it hangs over a bank: everywhere, and the longest caps more. */
  uSnowLip: { value: [0.16, 0.12] as [number, number] },
  uSnowCap: { value: [0.1, 0.42] as [number, number] },
  /** How far bare soil hangs over the edge of a bank: everywhere, and the longest tongues more. */
  uSoilSpill: { value: [0.08, 0.5] as [number, number] },
  /** How ragged borders between ground materials are (noise on the border, in shares). */
  uEdgeRagged: { value: 0.35 },
  ...uniforms.fields,
  /** What worn ground turns into: colour (linear) and detail slot; which detail slots wear (1 per slot). */
  uWearColor: { value: [0.5, 0.35, 0.22] as [number, number, number] },
  uWearSlot: { value: -1 },
  uWearMask: { value: new Float32Array(MAX_SLOTS) as Float32Array<ArrayBufferLike> },
  /** Which detail slots accept fallen leaves/petals (1 for grass/soil, 0 for sand/stone/planks). */
  uLitterMask: { value: new Float32Array(MAX_SLOTS).fill(1) as Float32Array<ArrayBufferLike> },
  /** How much less water stands on each detail slot (in the puddles' field: 0 as any ground, 1 none): sand drinks it up. */
  uLaid: { value: new Float32Array(MAX_SLOTS) as Float32Array<ArrayBufferLike> },
  uSoaks: { value: new Float32Array(MAX_SLOTS) as Float32Array<ArrayBufferLike> },
  /** Terrace edges: light on the rounded lip, shade under the turf, how much the turf's strands and the cliff's stones show (0…1 each). */
  uLip: { value: 0.22 },
  uUnderLip: { value: 0.35 },
  uStrata: { value: 0.35 },
  /** The edge of what is neatly laid: the bevel's width (blocks) and tilt, the shade beside it and its reach (blocks). */
  uPaving: { value: new Vector4(0.055, 1.1, 0.5, 0.15) },
  /** Light and shade of the material detail as relief (bump), 0 = flat. */
  uDetailBump: { value: 1.5 },
  uIce: uniforms.waterLight.uIce,
  uIceColor: { value: [0.36, 0.74, 1.0] as [number, number, number] },
  /** How opaque clear ice is. */
  uIceAlpha: { value: 0.64 },
  /** Fallen leaves or petals scattered on what faces up (0…1), in two colors (linear). */
  uLitter: { value: 0 },
  uLitterA: { value: [0.85, 0.35, 0.1] as [number, number, number] },
  uLitterB: { value: [0.95, 0.6, 0.15] as [number, number, number] },
  /** Night (0…1): stars twinkle in the water. */
  uStars: uniforms.waterLight.uStars,
  uDaylight: uniforms.waterLight.uDaylight,
  uSwellOffset: uniforms.waterLight.uSwellOffset,
  /** Caustics: the light the waves focus on the shallow bed (0…1), their size (per block), how fast they fade with depth. */
  uCaustics: uniforms.waterLight.uCaustics,
  uCausticScale: uniforms.waterLight.uCausticScale,
  uCausticFade: uniforms.waterLight.uCausticFade,
  /** How strongly the water over the bed takes its light's red away (per block of depth): the bed turns turquoise. */
  uBedTint: { value: 0.6 },
  /** Wet ground at the water's edge: how much darker it gets (0…1). */
  uWetDark: { value: 0.45 },
  /** By ponds and rivers it is wet for good: so far from it (blocks), and so much darker. */
  uWetRim: { value: new Vector2(0.42, 0.6) },
  /** Rain on the land: how wet it is and how far puddles spread, how hard it rains into them, the sky they mirror (linear), how dark soaked ground gets. */
  uWetness: uniforms.puddle.uWetness,
  uWetOpen: uniforms.puddle.uWetOpen,
  uWetShade: uniforms.puddle.uWetShade,
  /** Sheltered ground stays wet longest. By walls and cliffs: the share of the sky a spot sees (the bounced light's) below which it is fully sheltered, and from which not at all. */
  uShelter: { value: [0.2, 0.42] as [number, number] },
  /** (under crowns and at walls: the shelter map of snowCover.ts, `uniforms.snow`) */
  /** Sheltered ground still damp when the open ground has dried: how much darker it shows (× its wetness over the open ground's). */
  uShelterDark: { value: 2.5 },
  uPuddles: uniforms.puddle.uPuddles,
  uRain: uniforms.waterLight.uRain,
  uPuddleSky: uniforms.weather.uPuddleSky,
  uSoaked: { value: 0.14 },
  /** How white rime at its thickest is (the style's `uFrost` says how thick). */
  uFrostWhite: { value: 0.6 },
})

/** The water's look (set from `render.water` by the renderer). */
export const createWaterUniforms = (uniforms: Pick<SceneUniforms, 'waterField'>) => ({
  uRefractionStrength: { value: 0.85 },
  /** Depth (blocks) at which the water has turned from the shallows' colour to the deep one. */
  uClarity: { value: 2.2 },
  /** How opaque the shallows and the deep water are. */
  uShallowAlpha: { value: 0.6 },
  uDeepAlpha: { value: 0.92 },
  /** Foam at the shore (0…1), how far out it reaches (blocks of depth), its colour (linear). */
  uFoam: { value: 0.85 },
  uFoamWidth: { value: 0.35 },
  /** The thread of foam along the edge: of a pond, of a river, how wide (blocks). */
  uEdgeFoam: { value: new Vector3(0.75, 0.95, 0.12) },
  uFoamColor: { value: [0.95, 0.98, 1.0] as [number, number, number] },
  /** A rare night: the sea's surf glows where it breaks (0…1), in this colour (linear). Never a river's or a pond's. */
  uSeaGlow: { value: 0 },
  uSeaGlowColor: { value: [0.12, 0.75, 1.0] as [number, number, number] },
  /** Waves: their size (per block, larger = smaller waves) and how steep their slopes get. */
  uWaveScale: { value: 1.6 },
  uWaveStrength: { value: 0.35 },
  /** Sparks of the sun in the wave crests: how bright. */
  uGlints: { value: 2 },
  /** How bright the light's path on the waves is at most. */
  uSheen: { value: 0.16 },
  /** How much the light plays on the water now (0…1: none under clouds or in a moonless night; set every frame). */
  uPlay: { value: 1 },
  /** Where the sea ends it turns into the sky: into this colour (linear, set every frame), how much and how softly (see `render.water.horizonSoft`); how light the rain's rings are. */
  uSkyEdge: { value: [0.45, 0.75, 0.9] as [number, number, number] },
  uSeaEnd: { value: new Vector2(0.9, 0.05) },
  uRainRings: { value: 0.22 },
  ...uniforms.waterField,
  /** How much of its swell, surf and ripples a pond and a river lose (0…1). */
  uPondCalm: { value: 0.9 },
  uRiverCalm: { value: 0.5 },
  /** A river's run: blocks a second, how much its streaks show (0…1). */
  uFlowSpeed: { value: 0.9 },
  uFlow: { value: 0.6 },
})

export function createTerrainMaterial(uniforms: SceneUniforms): MeshLambertMaterial {
  const mat = new MeshLambertMaterial({ vertexColors: true })
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms.terrain, uniforms.waterField, uniforms.weather, uniforms.noise, uniforms.prints, {
      uTime: uniforms.style.uTime,
      uFrost: uniforms.style.uFrost,
    })
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute float detail;\nattribute vec3 color2;\nattribute vec2 groundPair;\nattribute vec2 wetness;\nattribute float bank;\nvarying float vBank;\nvarying vec2 vWet;\nvarying float vDetail;\nvarying vec3 vColor2;\nvarying vec2 vMat2;\nvarying vec3 vWPos;\nvarying vec3 vWNormal;\n' +
          'uniform float uBankLean;\n' +
          SNOW_NOISE_GLSL,
      )
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
        // winter: snow lies in slabs on what faces up, raised by its depth, the rim's slope tilting the normal
        float snowLift = 0.0;
        if (uSnow > 0.0 && uSnowDepth > 0.0) {
          // (thinner towards the water, none by it, none on a bank's bare earth; its lip lies as high as the ground that ends there)
          float earth = clamp((bank - 1.0) / 0.02, 0.0, 1.0) * mix(step(0.6, fract(detail + 0.5)), step(0.6, fract(groundPair.x + 0.5)), groundPair.y);
          float up = smoothstep(0.3, 0.75, normal.y) * (1.0 - smoothstep(0.04, 0.2, wetness.y)) * (1.0 - smoothstep(0.05, 0.3, earth));
          if (up > 0.0 && wetness.x <= 0.0) {
            vec2 xz = (modelMatrix * vec4(position, 1.0)).xz;
            float d = uSnowDepth * min(1.0, uSnow * 1.5) * up;
            vec2 off = snowTop(xz, normal, min(0.42, max(0.0, bank - 1.0) * uBankLean)) - xz;
            snowLift = d * snowSlabAt(xz, xz + off);
            const float e = 0.3;
            float gx = (snowSlabAt(xz + vec2(e, 0.0), xz + vec2(e, 0.0) + off) - snowSlabAt(xz - vec2(e, 0.0), xz - vec2(e, 0.0) + off)) * d / (2.0 * e);
            float gz = (snowSlabAt(xz + vec2(0.0, e), xz + vec2(0.0, e) + off) - snowSlabAt(xz - vec2(0.0, e), xz - vec2(0.0, e) + off)) * d / (2.0 * e);
            objectNormal = normalize(objectNormal - vec3(gx, 0.0, gz));
          }
        }`,
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\ntransformed.y += snowLift;\nvWet = wetness;\nvBank = bank;\nvDetail = detail;\nvColor2 = color2;\nvMat2 = groundPair;\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWNormal = normal;',
      )
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + GROUND_DECLS)
      .replace(
        '#include <color_fragment>',
        `${GROUND_SNOW_LIE}${GROUND_BORDER}
      if (!covered) {${GROUND_BLEND}${GROUND_CLIFF}${GROUND_LITTER}
      } else diffuseColor.rgb *= vColor.rgb;
      ${GROUND_SHORE}${GROUND_PUDDLES}${GROUND_FROST}${GROUND_SNOW}`,
      )
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>${GROUND_LIGHTS}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>${GROUND_NORMALS}`)
  }
  mat.customProgramCacheKey = () => 'terrain-round'
  return stylize(uniforms, mat)
}

export function createWaterMaterial(uniforms: SceneUniforms): MeshStandardMaterial {
  // physical: the sun glints off the waves and the sky shows in it (`envMap`, set by the renderer)
  const mat = new MeshStandardMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: DoubleSide, roughness: 0.14, metalness: 0 })
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms.terrain, uniforms.water, reflections, uniforms.waterOptics, uniforms.wave, uniforms.noise, {
      uTime: uniforms.style.uTime,
      uGust: uniforms.style.uGust,
    })
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute float detail;\nattribute vec2 wetness;\nvarying float vShore;\nvarying float vDepth;\nvarying vec3 vWPos;\nvarying vec3 vWNormal;\nvarying vec2 vRoll;',
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvShore = detail;\nvDepth = wetness.x;\nvWPos = (modelMatrix * vec4(position, 1.0)).xyz;\nvWNormal = normal;\nvRoll = 2.0 * uCurve * dot(vWPos.xz - uCurveCenter.xz, uCurveDir) * uCurveDir;',
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        ${NOISE_TEXTURE_GLSL}
        ${WATER_TRACE}
        uniform vec3 uPuddleSky;
        uniform float uIce;
        uniform float uRain;
        uniform vec3 uIceColor;
        uniform float uIceAlpha;
        uniform float uStars;
        varying float vShore;
        varying float vDepth;
        uniform vec3 uWaterDeep;
        uniform vec3 uWaterShallow;
        uniform float uClarity;
        uniform float uShallowAlpha;
        uniform float uDeepAlpha;
        uniform float uFoam;
        uniform float uFoamWidth;
        uniform vec3 uEdgeFoam;
        uniform vec3 uFoamColor;
        uniform float uSeaGlow;
        uniform vec3 uSeaGlowColor;
        uniform float uWaveScale;
        uniform float uWaveStrength;
        uniform float uGlints;
        uniform float uSheen;
        uniform float uPlay;
        uniform vec3 uSkyEdge;
        uniform vec2 uSeaEnd;
        uniform float uRainRings;
        uniform float uPondCalm;
        uniform float uRiverCalm;
        uniform float uFlowSpeed;
        uniform float uFlow;
        uniform float uTime;
        ${WATER_FIELD_GLSL}
        ${MENISCUS_GLSL}
        ${WATER_OPTICS_GLSL}
        #ifdef LOCAL_WATER_WAVES
        ${LOCAL_WAVE_GLSL}
        #endif
        ${WIND_GLSL}
        varying vec3 vWPos;
        varying vec3 vWNormal;
        varying vec2 vRoll;
        float wHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        ${RAIN_RINGS_GLSL}
        ${SWELL_GLSL}
        /** Analytical slope (dH/dx, dH/dz) of the three drifting wave layers in 3 texture fetches (was 9 via finite differences). */
        vec2 waveGrad(vec2 q, float t) {
          vec2 g0 = tNoiseGrad(q + vec2(t * 0.11, t * 0.07)).yz;
          vec2 g1 = tNoiseGrad(q * 1.9 - vec2(t * 0.09, -t * 0.12)).yz;
          vec2 g2 = tNoiseGrad(q * 4.3 + vec2(-t * 0.2, t * 0.17)).yz;
          return g0 * 0.6 + g1 * (0.3 * 1.9) + g2 * (0.1 * 4.3);
        }
        ${GLINTS_GLSL}`,
      )
      .replace(
        '#include <color_fragment>',
        `// (the colour says how far the water stands over the ground at its edge)
        vec3 emissiveAccum = vec3(0.0);
        float foam = 0.0;
        float ice = 0.0;
        float seaEnd = 0.0;
        vec3 rings = vec3(0.0);
        float waterCoverage = 1.0;
        float deep = smoothstep(0.0, uClarity, vDepth);
        vec2 phase = swellPhase(vWPos.xz);
        // The run-up film describes the shoreline only. Open water has no exposed sand to thin over.
        float film = mix(vColor.r, 1.0, deep);
        // what kind of water it is: a pond stands still, a river runs to the sea, the sea rolls in
        float still = 0.0;
        float flow = 0.0;
        vec2 flowDir = vec2(0.0);
        vec2 kindUv=waterUV(vWPos.xz);
        vec2 shore=shoreInfo(kindUv);
        if (islandWater(kindUv)) {
          vec4 kind = texture2D(uWaterMap, kindUv);
          vec2 run = waterVelocity(kind);
          still = kind.r;
          float len=length(run);
          if (len > .008) {
            flow = min(min(1.,len),kind.a);
            flowDir = run/len;
          }
        }
        // Use the type as well as velocity: a quiet river wake is not ocean surf.
        float waterKind=uHasShore>.5 && islandWater(kindUv) && shore.y>.01 ? shore.y : still>.5 ? .3333 : flow>.02 ? .6667 : 1.;
        float surfFactor=seaSurf(waterKind)+.14*riverSurf(waterKind);
        float lively = 1.0 - clamp(max(still,1.-step(.5,waterKind)) * uPondCalm + riverSurf(waterKind) * uRiverCalm, 0.0, 1.0);
        float runUp=washHeight(phase,waterKind);
        vec3 contact=waterMeniscus(vWPos,kindUv);
        {
          vec2 q = vWPos.xz;
          float t = uTime;
          float top = step(0.5, vWNormal.y);
          // the colour by depth: turquoise over the shallows, the bed showing through, deep blue further out
          float drift = tNoise(q * 0.31 + vec2(t * 0.05, t * 0.03));
          float swell = sin(phase.x + 0.48 * sin(phase.y)) * 0.7 + sin(phase.y) * 0.3;
          vec3 col = mix(uWaterShallow, uWaterDeep, deep) *
            (0.94 + 0.12 * drift + swell * mix(0.023, 0.076, deep) * top * lively);
          float alpha = mix(uShallowAlpha, uDeepAlpha, deep);
          // foam: organic broken frothy tongues and lacy patches lapping at the shore (never a uniform ring)
          if (uFoam > 0.0 && top > 0.5 && vShore < 0.64) {
            vec2 warp = vec2(tNoise(q * 1.4 + vec2(t * 0.16, -t * 0.12)), tNoise(q * 1.4 + vec2(-t * 0.13 + 7.1, t * 0.18))) - 0.5;
            vec2 fq = q + warp * 0.65;
            float frothA = tNoise(fq * 3.8 + vec2(t * 0.24, -t * 0.18));
            float frothB = tNoise(fq * 8.4 - vec2(t * 0.31, t * 0.22) + 4.2);
            // lace: thin torn threads where the two noises cross, not patches of paint
            float web = abs(frothA * 0.62 + frothB * 0.38 - 0.5);
            float lace = 1.0 - smoothstep(0.015, 0.065, web);
            float shoreD = min(vDepth, (1.0 - smoothstep(0.2, 0.52, vShore)) * uFoamWidth * 3.2);
            // uneven ragged edge that ebbs and swells slowly with the tide
            float tide = -runUp * surfFactor;
            float edgeMask = 1.0 - smoothstep(uFoamWidth * 0.08, uFoamWidth * 0.95, shoreD + tide + (frothA - 0.5) * uFoamWidth * 1.15);
            // secondary lapping wavelets further out, broken into arcs
            float near = 1.0 - smoothstep(uFoamWidth * 0.15, uFoamWidth * 3.0, shoreD);
            float waveBand = (1.0 - smoothstep(0.03, 0.12, abs(fract(shoreD * 2.1 - washPhase(phase)/6.2831853 + tNoise(q * 0.6) * 0.9 + (frothA - 0.5) * 0.9) - 0.5))) * near;
            foam = clamp(edgeMask * lace + waveBand * smoothstep(0.42, 0.62, frothA) * 0.38, 0.0, 1.0) * uFoam * (1.0 - smoothstep(0.54, 0.64, vShore)) * lively * surfFactor;
          }
          // a river's run: long pale streaks carried downstream (two sets taking turns, so they never smear)
          if (flow * uFlow > 0.01 && top > 0.5) {
            vec2 across = vec2(-flowDir.y, flowDir.x);
            float turn = fract(t * uFlowSpeed * 0.25);
            vec2 pa = q - flowDir * (turn * 4.0 * flow);
            vec2 pb = q - flowDir * (fract(turn + 0.5) * 4.0 * flow) + 3.7;
            float sa = tNoise(vec2(dot(pa, across) * 2.4, dot(pa, flowDir) * 0.42));
            float sb = tNoise(vec2(dot(pb, across) * 2.4, dot(pb, flowDir) * 0.42));
            float streak = smoothstep(0.55, 0.8, mix(sa, sb, abs(turn * 2.0 - 1.0))) * flow * uFlow;
            col = mix(col, uFoamColor, streak * 0.3);
            alpha = mix(alpha, 0.9, streak * 0.3);
          }
          // falls: white water running down in strands
          float fall = 1.0 - smoothstep(0.3, 0.75, vWNormal.y);
          if (fall > 0.0) {
            float side = abs(vWNormal.x) > abs(vWNormal.z) ? q.y : q.x;
            float strand = tNoise(vec2(side * 5.0, vWPos.y * 1.1 + t * 2.6)) * 0.6 + tNoise(vec2(side * 13.0 + 4.0, vWPos.y * 2.2 + t * 4.2)) * 0.4;
            col = mix(col, uWaterShallow, fall);
            foam = max(foam, fall * smoothstep(0.42, 0.78, strand) * 0.5);
            alpha = max(alpha, fall * 0.9);
          }
          // where it runs out over the sand: a clean line, a thin broken thread of foam along it
          float run = film + (tNoise(q * 2.2 + vec2(t * 0.05, -t * 0.04)) - 0.5) * 0.12;
          // Only the thin film already meshed at the coast can wash in and out.
          run += runUp/.22 * (1.-smoothstep(.35,.95,film)) * (1.-deep);
          run = clamp(run,0.,1.);
          float runW = max(fwidth(run), 0.02);
          float shown = mix(1.0, smoothstep(${FILM_END} - runW, ${FILM_END} + runW, run), top);
          float lip = shown * top * (1.0 - smoothstep(0.2, 0.3 + runW, run)) * smoothstep(0.3, 0.55, tNoise(q * 1.1 + t * 0.06));
          foam = max(foam, lip * uFoam * 0.85 * surfFactor);
          // by ponds and rivers a thin soft thread lies along the edge, torn here and there; a river's is pulled along
          // with the run, and a second one comes and goes further out
          float inland = 1.0 - seaSurf(waterKind);
          float off = vColor.g - 0.5;
          if (inland * top > 0.0 && off < 0.49) {
            float river = riverSurf(waterKind);
            vec2 eq = q - flowDir * t * 0.35 * river;
            float torn = tNoise(eq * 4.6 + vec2(t * 0.05, -t * 0.04));
            float from = off - 0.02 + (torn - 0.5) * uEdgeFoam.z * 0.7;
            // a fine line at the very edge, thinner here and thicker there, and single bubbles that came off it
            float wide = uEdgeFoam.z * mix(0.22, 0.62, smoothstep(0.3, 0.7, tNoise(eq * 1.3 + 3.1)));
            // (water that washes further up lies clear past it)
            float thread = 1.0 - smoothstep(wide * 0.35, wide, abs(from));
            float bubbles = smoothstep(0.6, 0.78, tNoise(eq * 17.0 + torn)) * (1.0 - smoothstep(uEdgeFoam.z * 0.3, uEdgeFoam.z * 1.6, abs(from)));
            thread = max(thread, bubbles * 0.7);
            float lap = 0.24 + 0.1 * sin(washPhase(phase) + torn * 3.0);
            float second = river * (1.0 - smoothstep(0.01, 0.045, abs(from - lap))) * smoothstep(0.48, 0.66, tNoise(eq * 2.1 + 8.3)) * smoothstep(0.35, 0.6, tNoise(eq * 9.0)) * 0.6;
            foam = max(foam, shown * max(thread, second) * mix(uEdgeFoam.x, uEdgeFoam.y, river));
          }
          // Broken patches on water that actually moves around the obstacle.
          // In the lee and in ponds there is just a subtle capillary slope.
          float caughtFoam=contact.z*flow*surfFactor*smoothstep(.49,.72,tNoise(q*7.5-flowDir*t*.23))*top;
          foam=max(foam,caughtFoam*uFoam*.34);
          col*=1.-contact.z*top*.045*(1.-uIce);
          col = mix(col, uFoamColor, foam);
          alpha = mix(alpha, 0.92, foam);
          // At grazing angles the water picks up the local sky color, including sunset and overcast. (The world rolls
          // away: so does the surface, down to edge-on where the sea ends.)
          vec3 rolled = vWNormal + vec3(vRoll.x, 0.0, vRoll.y) * top;
          float facing = dot(normalize(vViewPosition), normalize((viewMatrix * vec4(rolled, 0.0)).xyz));
          // past the horizon: the near sea hides it (water writes no depth, and may be drawn in any order)
          if (facing * top < -0.03) discard;
          float ndv = clamp(facing, 0.0, 1.0);
          seaEnd = exp(-ndv * ndv / uSeaEnd.y) * uSeaEnd.x * top;
          float fres = pow(1.0 - ndv, 3.0) * (1.0 - foam) * top;
          col = mix(col, mix(uWaterShallow, uPuddleSky, 0.72), fres * 0.38);
          alpha = mix(alpha, 1.0, fres * 0.26);
          if (uRain > 0.0) {
            rings = rainRings(q, t) * top * (1.0 - foam) * (1.0 - uIce) * min(1.0, uRain * 2.0);
            col = mix(col, vec3(0.85, 0.94, 0.97), min(rings.z * uRainRings, 0.6));
          }
          // winter: ice from the banks out, a ragged edge, frosty and nearly opaque
          if (uIce > 0.0) {
            float edge = vShore + (tNoise(q * 0.9) - 0.5) * 0.25 + (tNoise(q * 3.1) - 0.5) * 0.08;
            float line = 0.64 - uIce * 0.55;
            float w = max(fwidth(edge) * 0.75, 1e-4);
            ice = top * smoothstep(line - w, line + w, edge);
            // clear blue glass, the bed showing through; a white rim where it ends, pale cracks and clouds of frost
            float rim = 1.0 - smoothstep(0.0, 0.05, edge - line);
            float crackA = abs(tNoise(q * 1.3 + 3.1) - 0.5);
            float crackB = abs(tNoise(q * 2.9 + 8.7) - 0.5);
            float crack = max(1.0 - smoothstep(0.0, 0.016, crackA), (1.0 - smoothstep(0.0, 0.012, crackB)) * 0.5);
            float cloud = smoothstep(0.5, 0.85, tNoise(q * 0.8 + 1.7) * 0.7 + tNoise(q * 5.0) * 0.3);
            float white = clamp(max(rim * 0.8, max(crack * 0.45, cloud * 0.4)), 0.0, 1.0);
            col = mix(col, mix(uIceColor, vec3(0.92, 0.97, 1.0), white), ice);
            alpha = mix(alpha, mix(uIceAlpha, 0.9, white), ice);
            foam *= 1.0 - ice;
          }
          // at night the stars show in the open water: a point here and there, twinkling, wobbled by the swell
          if (uStars > 0.0) {
            vec2 sq = q * 0.8 + vec2(sin(t * 0.7 + q.y) , cos(t * 0.6 + q.x)) * 0.04;
            vec2 cell = floor(sq);
            vec2 at = cell + 0.2 + 0.6 * vec2(wHash(cell), wHash(cell + 17.0));
            float big = wHash(cell + 5.0);
            float d = length(sq - at);
            float twinkle = 0.55 + 0.45 * sin(t * (1.5 + big * 3.0) + big * 40.0);
            float star = step(0.55, big) * smoothstep(0.018 + big * 0.018, 0.0, d) * twinkle;
            emissiveAccum = vec3(1.0, 0.95, 0.82) * star * uStars * top * (1.0 - ice) * (1.0 - foam);
          }
          // a rare night: the surf glows blue where it breaks, in drifting patches (only the sea's)
          if (uSeaGlow > 0.0 && foam > 0.0) {
            float spark = smoothstep(0.45, 0.8, tNoise(q * 1.6 + vec2(t * 0.05, -t * 0.04)));
            emissiveAccum += uSeaGlowColor * foam * seaSurf(waterKind) * spark * uSeaGlow * 2.5;
          }
          // thin as glass where it runs out over the sand, gone where the sand comes through (ice melts away softly)
          float thin = mix(1.0, film * film * (3.0 - 2.0 * film), top);
          waterCoverage = mix(shown * max(foam, 0.45 + 0.55 * thin), thin, ice);
          alpha *= waterCoverage;
          diffuseColor.rgb *= col;
          diffuseColor.a *= alpha;
        }`,
      )
      // foam is matte, ice a dull mirror
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(mix(roughnessFactor, 0.85, foam), 0.22, ice);')
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        vec2 rippleUV = vWPos.xz * uWaveScale;
        float footprint = max(length(dFdx(rippleUV)), length(dFdy(rippleUV)));
        vec2 localSlope = vec2(0.);
        #ifdef LOCAL_WATER_WAVES
        if (vWNormal.y > 0.5 && uWaveReady > 0. && ice < .95) {
          float resolved = 1.-smoothstep(.1,.35,footprint/uWaveScale);
          if(resolved > 0.) localSlope = localWaveSlope(vWPos.xz) * resolved * (1.-ice) * (1.-foam) * smoothstep(.16,.58,film);
        }
        #endif
        if (vWNormal.y > 0.5 && (uWaveStrength > 0.0 || contact.z > 0.0 || dot(localSlope,localSlope) > 0. || rings.z > 0.)) {
          float fine = 1.0 - smoothstep(0.11, 0.48, footprint);
          vec2 ripple = waveGrad(rippleUV, uTime) * fine;
          vec2 swell = swellSlope(phase);
          vec2 g = ripple * (0.72 * mix(1.0, 0.45, still * uPondCalm)) + swell * (mix(0.22, 0.82, deep) * lively);
          // the weather's wind (1 = a light breeze) roughens them
          // (and each gust ruffles the water as it crosses it, after the crowns and the grass)
          float ws = uWaveStrength * (0.6 + 0.4 * uWind * windGain(vWPos.xz, ${WIND_DELAY.water.toFixed(2)})) * (1.0 - foam) * (1.0 - ice * 0.9);
          vec2 capillary = contact.xy * (1.-ice) * (1.-foam);
          vec2 slope = g*ws+capillary+localSlope+rings.xy*0.55;
          vec3 nw = normalize(vec3(-slope.x, 1.0, -slope.y));
          normal = normalize((viewMatrix * vec4(nw, 0.0)).xyz);
        }`,
      )
      // stars glow by themselves (night light doesn't dim them)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += emissiveAccum;')
      // Soft streaks on sunlit crests, faded when the wave field is too fine for the pixel.
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        #if NUM_DIR_LIGHTS > 0
        // the light's own path over the water; aside of it a steep wave would throw back a dull blot
        vec3 halfway = normalize(directLight.direction + geometryViewDir) * mat3(viewMatrix);
        float path = lightPath(halfway);
        // (near its middle it would be white from edge to edge: it nears uSheen and no more)
        vec3 sheen = reflectedLight.directSpecular;
        reflectedLight.directSpecular *= path * uPlay / (1.0 + max(sheen.r, max(sheen.g, sheen.b)) / uSheen);
        if (uGlints * uPlay > 0.0 && vWNormal.y > 0.5) {
          vec2 leans = waveGrad(vWPos.xz * uWaveScale * vec2(1.25, 1.8), uTime) * 2.6 + localSlope;
          float spark = glints(vWPos.xz, leans, halfway, path, uTime);
          reflectedLight.directSpecular += directLight.color * spark * uGlints * uPlay * (1.0 - foam) * (1.0 - ice) * smoothstep(0.1, 0.65, vDepth) * smoothstep(0.2, 0.6, film);
        }
        #endif`,
      )
      .replace(
        '#include <opaque_fragment>',
        `
        #ifdef SCENE_WATER
        if (uSceneReflection > 0.0 && vWNormal.y > 0.5 && ice < 0.95 && foam < 0.95) {
          vec3 worldEye = normalize(vViewPosition) * mat3(viewMatrix);
          vec3 waterN = normalize(mix(vec3(0.,1.,0.), normal * mat3(viewMatrix),0.22));
          vec3 rayDir = reflect(-worldEye, waterN);
          vec3 surface = cameraPosition - vViewPosition * mat3(viewMatrix);
          // A grazing wave can redirect the ray into the pond and mirror submerged swimmers.
          vec4 bankHit = rayDir.y > 0.0 ? traceBank(surface, rayDir) : vec4(0.0);
          if(uCloudBase>0.0 && rayDir.y>0.08){
            vec2 skyPoint=vWPos.xz+rayDir.xz*((uCloudBase+0.35*cloudDepth-vWPos.y)/rayDir.y);
            vec3 cap=textureLod(uCloudField,cloudUV(skyPoint),0.0).rgb;
            float skyMix=smoothstep(0.04,0.53,cap.r)*(1.0-ice)*(1.0-foam)*(1.0-bankHit.a);
            outgoingLight=mix(outgoingLight,uPuddleSky*(0.75+0.55*cap.b),skyMix*(0.08+0.27*(1.0-worldEye.y)));
          }
          float weight = bankHit.a * (1.0-ice) * (1.0-foam) * (0.38 + 0.52*pow(1.0-clamp(worldEye.y,0.0,1.0),2.0));
          outgoingLight = mix(outgoingLight, bankHit.rgb * vec3(0.82,0.96,1.0), weight);
          diffuseColor.a = mix(diffuseColor.a,1.0,weight);
        }
        #endif
        #ifdef WATER_REFRACTION
        if(uOpticsReady>.5 && vWNormal.y>.5 && ice<.95 && foam<.95 && waterCoverage>.01) {
          vec4 transmitted=waterTransmission(-vViewPosition,normal,vWPos.y,waterKind,
            (1.-foam)*(1.-ice)*smoothstep(.14,.72,film));
          // Match the old alpha blend exactly when transmission is invalid.
          // The accepted background replaces only the previously transparent share;
          // the lit surface, foam, reflections and the thin film retain their coverage.
          float added=max(0.,waterCoverage-diffuseColor.a)*transmitted.a*(1.-ice);
          float combined=diffuseColor.a+added;
          outgoingLight=(outgoingLight*diffuseColor.a+transmitted.rgb*added)/max(.0001,combined);
          diffuseColor.a=combined;
        }
        #endif
        // the sea does not end in a line: its last stretch is the sky's own colour
        outgoingLight = mix(outgoingLight, uSkyEdge, seaEnd);
        diffuseColor.a = mix(diffuseColor.a, 1.0, seaEnd);
        #include <opaque_fragment>`,
      )
      // the sky picture is for the mirror only: the sky's light on the water already comes from the light probe
      .replace('#include <lights_fragment_maps>', ShaderChunk.lights_fragment_maps.replace('iblIrradiance += getIBLIrradiance( geometryNormal );', ''))
  }
  mat.customProgramCacheKey = () => 'water-round'
  // (its pictures take up all the room a shader has for them: the lamps shine on the bed, not on the water)
  return stylize(uniforms, mat, { lamps: false })
}
