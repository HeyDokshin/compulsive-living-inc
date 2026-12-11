import { DoubleSide, MeshLambertMaterial, MeshStandardMaterial, ShaderChunk, type Texture } from 'three'
import { PUDDLE_GLSL, puddleUniforms } from './puddles'
import { SNOW_NOISE_GLSL, snowUniforms } from './snowCover'
import { stylize, styleUniforms } from './style'
import { LAMP_DECLS, lampLight, weatherUniforms } from './surfaceWeather'

/** Detail slots the shader knows (same as BlockAtlas.MAX_DETAIL_SLOTS). */
const MAX_SLOTS = 16

/**
 * Materials of the rounded island (no pixel textures):
 * - ground: vertex colors (block colors, lawn patches, crease shade) and, close up, the light and
 *   shade of procedural materials (grass blades, rock, sand…) mapped from three sides in world
 *   space from a detail atlas; mipmaps fade it out with distance;
 * - water: a soft color with moving glints and lighter edges, all in the shader.
 */

export const terrainUniforms = {
  uDetailAtlas: { value: null as Texture | null },
  /** Columns and rows of the detail atlas. */
  uDetailGrid: { value: [4, 2] as [number, number] },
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
  /** Season cover (0…1): snow lying on what faces up, ice on the water from the banks; their colors (linear). */
  uSnow: snowUniforms.uSnow,
  uSnowColor: { value: [0.9, 0.945, 1.0] as [number, number, number] },
  /** Snow lies in slabs this thick (blocks) where it is deep, with a rounded rim this soft (in drift units); contact rim shadow & glints. */
  uSnowDepth: snowUniforms.uSnowDepth,
  uSnowEdge: snowUniforms.uSnowEdge,
  uSnowGone: snowUniforms.uSnowGone,
  uSnowGoneOn: snowUniforms.uSnowGoneOn,
  uSnowGoneOrigin: snowUniforms.uSnowGoneOrigin,
  uSnowGoneSize: snowUniforms.uSnowGoneSize,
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
  /** How far snow and bare soil hang over the edge of a bank (blocks): everywhere, and the longest tongues more. */
  uSnowSpill: { value: [0.16, 0.46] as [number, number] },
  uSoilSpill: { value: [0.08, 0.5] as [number, number] },
  /** How ragged borders between ground materials are (noise on the border, in shares). */
  uEdgeRagged: { value: 0.35 },
  /** Worn ground (trails): one byte per column, where the island's corner is and how big it is; off when 0. */
  uWear: { value: null as Texture | null },
  uWearOn: { value: 0 },
  uWearOrigin: { value: [0, 0] as [number, number] },
  uWearSize: { value: [1, 1] as [number, number] },
  /** What worn ground turns into: colour (linear) and detail slot; which detail slots wear (1 per slot). */
  uWearColor: { value: [0.5, 0.35, 0.22] as [number, number, number] },
  uWearSlot: { value: -1 },
  uWearMask: { value: new Float32Array(MAX_SLOTS) as Float32Array<ArrayBufferLike> },
  /** Which detail slots accept fallen leaves/petals (1 for grass/soil, 0 for sand/stone/planks). */
  uLitterMask: { value: new Float32Array(MAX_SLOTS).fill(1) as Float32Array<ArrayBufferLike> },
  /** How much less water stands on each detail slot (in the puddles' field: 0 as any ground, 1 none): sand drinks it up. */
  uSoaks: { value: new Float32Array(MAX_SLOTS) as Float32Array<ArrayBufferLike> },
  /** Terrace edges: light on the rounded lip, shade under it, earthy layers and pebbles down the cliff (0…1 each). */
  uLip: { value: 0.22 },
  uUnderLip: { value: 0.35 },
  uStrata: { value: 0.35 },
  uPebbles: { value: 0.5 },
  /** Light and shade of the material detail as relief (bump), 0 = flat. */
  uDetailBump: { value: 1.5 },
  uIce: { value: 0 },
  uIceColor: { value: [0.36, 0.74, 1.0] as [number, number, number] },
  /** How opaque clear ice is. */
  uIceAlpha: { value: 0.64 },
  /** Fallen leaves or petals scattered on what faces up (0…1), in two colors (linear). */
  uLitter: { value: 0 },
  uLitterA: { value: [0.85, 0.35, 0.1] as [number, number, number] },
  uLitterB: { value: [0.95, 0.6, 0.15] as [number, number, number] },
  /** Night (0…1): stars twinkle in the water. */
  uStars: { value: 0 },
  /** Caustics: the light the waves focus on the shallow bed (0…1), their size (per block), how fast they fade with depth. */
  uCaustics: { value: 0.6 },
  uCausticScale: { value: 0.8 },
  uCausticFade: { value: 0.8 },
  /** How strongly the water over the bed takes its light's red away (per block of depth): the bed turns turquoise. */
  uBedTint: { value: 0.6 },
  /** Wet ground at the water's edge: how much darker it gets (0…1). */
  uWetDark: { value: 0.45 },
  /** Rain on the land: how wet it is and how far puddles spread, how hard it rains into them, the sky they mirror (linear), how dark soaked ground gets. */
  uWetness: puddleUniforms.uWetness,
  uPuddles: puddleUniforms.uPuddles,
  uRain: { value: 0 },
  uPuddleSky: weatherUniforms.uPuddleSky,
  uSoaked: { value: 0.14 },
  /** How white rime at its thickest is (`styleUniforms.uFrost` says how thick). */
  uFrostWhite: { value: 0.6 },
}

/** The water's look (set from `render.water` by the renderer). */
export const waterUniforms = {
  /** Depth (blocks) at which the water has turned from the shallows' colour to the deep one. */
  uClarity: { value: 2.2 },
  /** How opaque the shallows and the deep water are. */
  uShallowAlpha: { value: 0.6 },
  uDeepAlpha: { value: 0.9 },
  /** Foam at the shore (0…1), how far out it reaches (blocks of depth), its colour (linear). */
  uFoam: { value: 0.85 },
  uFoamWidth: { value: 0.35 },
  uFoamColor: { value: [0.95, 0.98, 1.0] as [number, number, number] },
  /** Waves: their size (per block, larger = smaller waves) and how steep their slopes get. */
  uWaveScale: { value: 1.6 },
  uWaveStrength: { value: 0.35 },
}

/** Noise and the snow's drifts, shared with snowCover.ts and style.ts. */
const NOISE = SNOW_NOISE_GLSL

const DECLS = `
#define MAX_SLOTS ${MAX_SLOTS}
uniform vec2 uVariants[MAX_SLOTS];
uniform vec4 uVariantLooks[MAX_SLOTS];
uniform float uVarietyScale;
uniform float uVarietyTint;
uniform vec3 uSnowColor;
uniform float uSnowRimShadow;
uniform float uSnowRim;
uniform float uBankLean;
uniform vec2 uSnowSpill;
uniform vec2 uSoilSpill;
uniform float uSnowGlint;
uniform float uSnowBreak;
uniform float uSnowRelief;
uniform vec3 uLawnTint;
uniform float uDetailBump;
uniform float uLitter;
uniform vec3 uLitterA;
uniform vec3 uLitterB;
uniform float uLitterMask[MAX_SLOTS];
uniform float uSoaks[MAX_SLOTS];
float soakOf(float slot) { return slot < -0.5 ? 0.0 : uSoaks[int(floor(slot + 0.5))]; }
${NOISE}${PUDDLE_GLSL}
/** Wind-blown ripples and drifts on the snow (height, blocks). */
float snowWaves(vec2 p) {
  vec2 w = vec2(p.x * 0.8 + p.y * 0.6, p.y * 0.8 - p.x * 0.6);
  return vNoise(w * 0.42 + 2.0) * 0.85 + vNoise(p * vec2(0.8, 1.15) + 7.0) * 0.28 + vNoise(w * 3.3) * 0.05;
}
uniform float uRain;
uniform vec3 uPuddleSky;
uniform float uWetSheen;
uniform float uSoaked;
${LAMP_DECLS}
uniform float uFrost;
uniform float uFrostWhite;
uniform sampler2D uDetailAtlas;
uniform vec2 uDetailGrid;
uniform float uDetailStrength;
uniform float uDetailScale;
uniform float uDetailFine;
uniform float uDetailFineScale;
uniform float uDetailSharp;
uniform float uDetailContrast;
uniform float uEdgeRagged;
uniform sampler2D uWear;
uniform float uWearOn;
uniform vec2 uWearOrigin;
uniform vec2 uWearSize;
uniform vec3 uWearColor;
uniform float uWearSlot;
uniform float uWearMask[MAX_SLOTS];
uniform float uLip;
uniform float uUnderLip;
uniform float uStrata;
uniform float uPebbles;
uniform float uTime;
uniform float uCaustics;
uniform float uCausticScale;
uniform float uCausticFade;
uniform float uWetDark;
uniform float uBedTint;
uniform vec3 uWaterShallow;
uniform float uIce;
varying vec2 vWet;
varying float vBank;
varying float vDetail;
varying vec3 vColor2;
varying vec2 vMat2;
varying vec3 vWPos;
varying vec3 vWNormal;
vec3 detailTap(vec2 p, vec2 tile) {
  // inside one atlas tile, with gradients of the continuous coordinate (no seams where it wraps)
  vec2 cell = 1.0 / uDetailGrid;
  vec2 uv = (tile + 0.02 + fract(p) * 0.96) * cell;
  vec2 g = cell * 0.96 * uDetailSharp;
  return textureGrad(uDetailAtlas, uv, dFdx(p) * g, dFdy(p) * g).rgb;
}
/** Bright lines the waves focus on the bed: the ridges of two drifting, warped noises. */
float caustic(vec2 p, float t) {
  vec2 q = p + vec2(vNoise(p * 0.7 + t * 0.21), vNoise(p * 0.7 - t * 0.17 + 5.3)) * 1.6;
  float a = 1.0 - abs(vNoise(q * 1.9 + t * 0.13) * 2.0 - 1.0);
  float b = 1.0 - abs(vNoise(q * 2.7 - t * 0.11 + 9.1) * 2.0 - 1.0);
  return pow(a, 7.0) + pow(b, 9.0) * 0.7;
}
/** 0…1 along a bank: how long the tongues hanging over it are there, rounded. */
float tongue(vec2 xz) {
  float n = vNoise(xz * 1.2 + 5.0) * 0.55 + vNoise(xz * 2.7 + 9.0) * 0.45;
  return smoothstep(0.25, 0.85, n);
}
/** Is what hangs this long still there, so far down? (a line a pixel wide) */
float spill(float down, float hang) {
  float l = hang - down;
  float w = max(fwidth(l) * 0.75, 1e-4);
  return smoothstep(-w, w, l);
}
vec3 detailTri(float slot, vec3 p, vec3 w) {
  vec2 tile = vec2(mod(slot, uDetailGrid.x), floor(slot / uDetailGrid.x));
  vec3 d = detailTap(p.zy, tile) * w.x + detailTap(p.xz, tile) * w.y + detailTap(p.xy, tile) * w.z;
  if (uDetailFine > 0.0) {
    // the same material again, finer and shifted: small blades and grains over the big tufts
    vec3 q = p * uDetailFineScale + vec3(0.37, 0.11, 0.73);
    vec3 f = detailTap(q.zy, tile) * w.x + detailTap(q.xz, tile) * w.y + detailTap(q.xy, tile) * w.z;
    d *= 1.0 + (f - 0.5) * 2.0 * uDetailFine;
  }
  return 0.5 + (d - 0.5) * uDetailContrast;
}
`

export function createTerrainMaterial(): MeshLambertMaterial {
  const mat = new MeshLambertMaterial({ vertexColors: true })
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, terrainUniforms, weatherUniforms, { uTime: styleUniforms.uTime, uFrost: styleUniforms.uFrost })
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute float detail;\nattribute vec3 color2;\nattribute vec2 groundPair;\nattribute vec2 wetness;\nattribute float bank;\nvarying float vBank;\nvarying vec2 vWet;\nvarying float vDetail;\nvarying vec3 vColor2;\nvarying vec2 vMat2;\nvarying vec3 vWPos;\nvarying vec3 vWNormal;\n' +
          'uniform float uBankLean;\n' +
          NOISE,
      )
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
        // winter: snow lies in slabs on what faces up, raised by its depth, the rim's slope tilting the normal
        float snowLift = 0.0;
        if (uSnow > 0.0 && uSnowDepth > 0.0) {
          // (thinner towards the water, none by it, none on a bank's bare earth)
          float up = smoothstep(0.3, 0.75, normal.y) * (1.0 - smoothstep(0.04, 0.2, wetness.y)) * (1.0 - smoothstep(0.05, 0.3, min(bank, 1.0) * groundPair.y));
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
      .replace('#include <common>', '#include <common>\n' + DECLS)
      .replace(
        '#include <color_fragment>',
        `
      // on a bank, and how far down it (blocks)
      float onBank = min(vBank, 1.0);
      float down = vBank - 1.0;
      // a border between two materials, drawn per pixel where their shares meet, ragged with noise
      float edge = vMat2.y + ((vNoise(vWPos.xz * 2.7 + 11.0) - 0.5) * 0.7 + (vNoise(vWPos.xz * 8.3 + 3.0) - 0.5) * 0.3) * uEdgeRagged;
      // the turf hangs over a bank in tongues and blades
      edge += onBank * ((vNoise(vWPos.xz * 5.1 + 2.0) - 0.5) * 0.45 + (vNoise(vec2((vWPos.x + vWPos.z) * 17.0, vWPos.y * 2.0)) - 0.5) * 0.4);
      float edgeW = max(fwidth(edge) * 0.75, 0.002);
      float second = smoothstep(0.5 - edgeW, 0.5 + edgeW, edge);
      diffuseColor.rgb *= mix(vColor.rgb, vColor2, second);
      float detailSlot = second > 0.5 ? vMat2.x : vDetail;
      float groundRelief = 0.5;
      if (detailSlot > -0.5) {
        float slot = floor(detailSlot + 0.5);
        vec3 w = pow(abs(normalize(vWNormal)), vec3(4.0));
        w /= (w.x + w.y + w.z + 1e-5);
        vec3 p = vWPos * uDetailScale;
        vec3 d = uDetailStrength > 0.0 ? detailTri(slot, p, w) : vec3(0.5);
        // patches of other materials over this one (clover, a meadow, dry grass…), each its own tint
        vec2 vr = uVariants[int(slot)];
        for (int k = 0; k < 3; k++) {
          if (float(k) >= vr.y) break;
          float vs = vr.x + float(k);
          vec4 look = uVariantLooks[int(vs)];
          vec2 q = vWPos.xz * uVarietyScale * (1.0 + 0.31 * float(k)) + float(k) * 17.3;
          float m = smoothstep(1.0 - look.w - 0.07, 1.0 - look.w + 0.07, vPatch(q));
          if (m <= 0.0) continue;
          diffuseColor.rgb *= mix(vec3(1.0), look.rgb, m * uVarietyTint);
          if (uDetailStrength > 0.0) d = mix(d, detailTri(vs, p, w), m);
        }
        diffuseColor.rgb *= mix(vec3(1.0), max(d, 0.0) * 2.0, uDetailStrength);
        groundRelief = dot(d, vec3(0.3333)) * uDetailStrength;
        if (uLitterMask[int(slot)] > 0.5) diffuseColor.rgb *= uLawnTint;
      }
      float bare = 0.0;
      if (uWearOn > 0.5 && detailSlot > -0.5 && uWearMask[int(floor(detailSlot + 0.5))] > 0.5) {
        // worn ground: trails where people walk, their edge ragged, grass tongues left in the middle
        vec3 wn = normalize(vWNormal);
        float wv = texture2D(uWear, (vWPos.xz - uWearOrigin) / uWearSize).r;
        float wr = (vNoise(vWPos.xz * 1.3 + 2.7) - 0.5) * 0.42 + (vNoise(vWPos.xz * 4.7) - 0.5) * 0.24 + (vNoise(vWPos.xz * 13.0) - 0.5) * 0.08;
        float worn = smoothstep(0.44, 0.52, wv + wr) * mix(smoothstep(0.55, 0.85, wn.y), spill(down, uSoilSpill.x + uSoilSpill.y * tongue(vWPos.xz + 31.0)), onBank);
        if (worn > 0.0) {
          vec3 dirt = uWearColor * (0.92 + 0.16 * vNoise(vWPos.xz * 0.7));
          float dRelief = 0.5;
          if (uWearSlot > -0.5 && uDetailStrength > 0.0) {
            vec3 w3 = pow(abs(wn), vec3(4.0));
            w3 /= (w3.x + w3.y + w3.z + 1e-5);
            vec3 dd = detailTri(uWearSlot, vWPos * uDetailScale, w3);
            dirt *= mix(vec3(1.0), max(dd, 0.0) * 2.0, uDetailStrength);
            dRelief = dot(dd, vec3(0.3333)) * uDetailStrength;
          }
          // the grass at the trail's rim is trodden darker
          float rim = smoothstep(0.3, 0.44, wv + wr) * (1.0 - worn);
          diffuseColor.rgb *= 1.0 - rim * 0.18;
          diffuseColor.rgb = mix(diffuseColor.rgb, dirt, worn);
          groundRelief = mix(groundRelief, dRelief, worn);
          bare = worn;
        }
      }
      {
        // terraces (one block high: their tops lie on whole heights): a bevelled lip catching the
        // light, shade just under it, and the cliff below in earthy layers with a few pebbles
        vec3 tn = normalize(vWNormal);
        // (only where the bank is bare: the turf hanging over it stays grass)
        float cliff = (1.0 - smoothstep(0.2, 0.55, tn.y)) * mix(1.0, second, onBank);
        float lip = smoothstep(0.3, 0.55, tn.y) * (1.0 - smoothstep(0.8, 0.96, tn.y));
        // along the face: whichever of x and z it runs along
        float along = abs(tn.x) > abs(tn.z) ? vWPos.z : vWPos.x;
        float wob = (vNoise(vec2(along * 0.9, vWPos.y * 0.5) + 4.1) - 0.5) * 0.12;
        float layers = vNoise(vec2(along * 0.35, (vWPos.y + wob) * 7.0)) * 0.65 + vNoise(vec2(along * 1.7, (vWPos.y + wob) * 15.0)) * 0.35;
        vec2 pc = vec2(along, vWPos.y) * 5.0;
        vec2 pcell = floor(pc);
        float ph = vHash(pcell + 0.71);
        float pebble = step(1.0 - 0.18 * uPebbles, ph) * (1.0 - smoothstep(0.18, 0.36, length(fract(pc) - 0.5 + (vec2(vHash(pcell + 3.1), vHash(pcell + 5.9)) - 0.5) * 0.3)));
        // the fringe of the turf shades the earth right under it
        float under = onBank * smoothstep(0.5, 0.56, edge) * (1.0 - smoothstep(0.56, 0.95, edge));
        // steep banks & dug pit walls shift toward warm layered earth/clay instead of stretching top sand/grass
        vec3 strataCol = mix(diffuseColor.rgb, vec3(0.42, 0.31, 0.21) * (0.88 + 0.24 * layers), cliff * 0.48);
        diffuseColor.rgb = strataCol;
        diffuseColor.rgb *= 1.0 + lip * uLip;
        diffuseColor.rgb *= 1.0 - under * uUnderLip;
        diffuseColor.rgb *= 1.0 + (layers - 0.5) * 2.0 * uStrata * cliff;
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.32 + vec3(0.03), pebble * cliff);
        // embossed: the layers and pebbles as relief
        groundRelief = mix(groundRelief, layers * 0.8 + pebble * 0.6, cliff * max(uStrata, uPebbles * 0.5));
      }
      if (uLitter > 0.0 && detailSlot > -0.5 && uLitterMask[int(floor(detailSlot + 0.5))] > 0.5) {
        // organic fallen leaves or petals in clustered drifts on lawns/soil (never confetti on sand beaches)
        float up = smoothstep(0.58, 0.86, normalize(vWNormal).y);
        float cluster = vPatch(vWPos.xz * 0.22 + 9.1);
        vec2 lp = vWPos.xz * 4.2 + vec2(vNoise(vWPos.xz * 1.7), vNoise(vWPos.xz * 1.7 + 4.3)) * 0.55;
        vec2 lc = floor(lp);
        vec2 lf = fract(lp) - 0.5;
        float lh = vHash(lc + 2.3);
        vec2 loff = (vec2(vHash(lc + 7.1), vHash(lc + 13.7)) - 0.5) * 0.45;
        float la = lh * 6.2831;
        vec2 lr = mat2(cos(la), -sin(la), sin(la), cos(la)) * (lf - loff);
        float leafShape = 1.0 - smoothstep(0.12, 0.24, length(lr * vec2(1.0, 1.85)));
        float chance = step(1.0 - uLitter * (0.08 + 0.34 * cluster * cluster), lh);
        float l = up * leafShape * chance;
        vec3 leafCol = mix(uLitterA, uLitterB, vHash(lc + 19.4)) * (0.85 + 0.25 * vHash(lc + 29.1));
        diffuseColor.rgb = mix(diffuseColor.rgb, leafCol, l * 0.82);
      }
      if (vWet.y > 0.0 && uWetDark > 0.0) {
        // wet ground at the edge of the water: darker, a little more saturated
        float wetK = vWet.y * (1.0 - uSnow) * (1.0 - smoothstep(0.0, 0.1, vWet.x));
        vec3 dark = diffuseColor.rgb * diffuseColor.rgb * 1.6;
        diffuseColor.rgb = mix(diffuseColor.rgb, min(dark, diffuseColor.rgb), wetK * uWetDark);
      }
      if (vWet.x > 0.0) {
        // under water: the water absorbs the red first, so the bed turns turquoise the deeper it lies
        float depth = vWet.x;
        diffuseColor.rgb *= pow(clamp(uWaterShallow * 1.25, 0.02, 1.0), vec3(min(depth, 3.0) * uBedTint));
      }
      if (vWet.x > 0.0 && uCaustics > 0.0) {
        // moving caustics light the shallow bed, fading with depth
        float depth = vWet.x;
        float up = smoothstep(0.2, 0.8, normalize(vWNormal).y);
        float c = caustic(vWPos.xz * uCausticScale, uTime) * smoothstep(0.0, 0.5, depth) * exp(-depth * uCausticFade) * up * (1.0 - uIce);
        diffuseColor.rgb *= 1.0 + c * uCaustics * 2.2;
      }
      float puddle = 0.0;
      float damp = 0.0;
      if (uWetness > 0.0 && vWet.x <= 0.0) {
        // rain: the ground soaks and darkens, and in its hollows water stands, mirroring the sky
        float wy = normalize(vWNormal).y;
        // (bare earth soaks darker than turf, and shines)
        damp = uWetness * smoothstep(0.2, 0.7, wy) * (0.35 + 0.65 * bare);
        diffuseColor.rgb *= 1.0 - uSoaked * uWetness * smoothstep(0.2, 0.7, wy) * (0.75 + 0.5 * bare);
        float field = puddleField(vWPos.xz) + (vNoise(vWPos.xz * 4.7) - 0.5) * 0.045 + (0.5 - groundRelief) * 0.03;
        // it stands neither on a slope nor by the water, and some ground drinks it up: the hollows are
        // shallower there, so a puddle's own outline goes round them
        float drinks = mix(soakOf(vDetail), soakOf(vMat2.x), smoothstep(0.3, 0.7, vMat2.y));
        field -= drinks + smoothstep(0.0, 0.3, vWet.y) * 0.4 + (1.0 - smoothstep(0.9, 0.995, wy)) * 0.5 + onBank;
        float level = smoothstep(0.8, 0.9, wy);
        puddle = puddleMask(field) * level;
        // mud round the rim
        float rim = smoothstep(puddleLine() - 0.07, puddleLine(), field) * level * (1.0 - puddle);
        diffuseColor.rgb *= 1.0 - rim * uSoaked;
        if (puddle > 0.0) {
          vec3 up = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
          float fres = pow(1.0 - clamp(dot(normalize(vViewPosition), up), 0.0, 1.0), 2.0);
          vec3 sky = uPuddleSky * (0.92 + 0.16 * vNoise(vWPos.xz * 1.4 + uTime * 0.12));
          // dark where it is deep, the sky in it as streaks of light
          float deepP = smoothstep(puddleLine(), puddleLine() + 0.12, field);
          float streak = smoothstep(0.35, 0.75, vNoise(vec2(vWPos.x - vWPos.z, (vWPos.x + vWPos.z) * 0.35) * 0.9 + uTime * 0.04));
          vec3 water = mix(diffuseColor.rgb * mix(0.6, 0.4, deepP), sky * 0.5, 0.2 + 0.22 * streak + 0.45 * fres);
          if (uRain > 0.0) {
            // drops ring in it: one ring at a time per cell, some cells resting when it rains less
            vec2 rq = vWPos.xz * 3.2;
            vec2 rc = floor(rq);
            float rh = vHash(rc + 2.7);
            float rt = fract(uTime * (0.8 + 0.6 * rh) + rh * 17.0);
            vec2 rp = 0.35 + 0.3 * vec2(vHash(rc + 5.1), vHash(rc + 8.3));
            float ring = 1.0 - smoothstep(0.02, 0.07, abs(length(fract(rq) - rp) - rt * 0.32));
            water += ring * (1.0 - rt) * step(vHash(rc + 11.9), 0.35 + uRain * 0.5) * 0.22;
          }
          diffuseColor.rgb = mix(diffuseColor.rgb, water, puddle);
          groundRelief = mix(groundRelief, 0.5, puddle);
        }
      }
      if (uFrost > 0.0 && vWet.x <= 0.0) {
        // rime: a thin white bloom on what faces up, thicker here and there
        float f = uFrost * smoothstep(0.25, 0.8, normalize(vWNormal).y) * (0.45 + 0.35 * vPatch(vWPos.xz * 0.6) + 0.2 * vNoise(vWPos.xz * 11.0));
        diffuseColor.rgb = mix(diffuseColor.rgb, uSnowColor * 0.94, clamp(f, 0.0, 1.0) * uFrostWhite);
      }
      float snowFactor = 0.0;
      if (uSnow > 0.0 && vWet.x < 0.02) {
        // sculpted pillowy snow slabs: crisp edge, soft ambient contact shadow on the grass right outside the rim
        // (everything that ends it is cut to a line a pixel wide: where it lies, the edge of a bank, the water)
        float face = normalize(vWNormal).y;
        float lipLine = face - 0.6 + (vNoise(vWPos.xz * 2.6) - 0.5) * 0.16;
        float lipW = max(fwidth(lipLine) * 0.75, 1e-4);
        float up = smoothstep(-lipW, lipW, lipLine);
        float drift = snowDriftAt(vWPos.xz, snowTop(vWPos.xz, normalize(vWNormal), min(0.42, max(0.0, down) * uBankLean)));
        float e = snowLine();
        // by the water the drifts run out, a ragged line: it ends there as it does anywhere
        float shoreAt = vWet.y + (vNoise(vWPos.xz * 1.1 + 17.0) - 0.5) * 0.16 + (vNoise(vWPos.xz * 3.7) - 0.5) * 0.06;
        drift = mix(drift, min(drift, e - 0.25), smoothstep(0.07, 0.3, shoreAt) * smoothstep(0.0, 0.04, vWet.y));
        // over the edge of a bank it hangs in tongues, shorter towards where it ends
        float hang = uSnowSpill.x + uSnowSpill.y * tongue(vWPos.xz) * smoothstep(e, e + uSnowEdge, drift);
        up = mix(up, spill(down, hang), step(0.5, onBank));
        float driftW = max(fwidth(drift) * 0.75, 1e-5);
        // how deep it lies: 0 at its rim, 1 where it is full; the thin rim breaks up over the ground's relief:
        // blades and stones stand out of it, flecks of it lie on past its end
        float deep = (drift - e) / uSnowEdge;
        float thin = 1.0 - smoothstep(0.0, 1.0, abs(deep));
        float broken = deep + ((vNoise(vWPos.xz * 2.9 + 4.0) - 0.5) * 0.7 + (vNoise(vWPos.xz * 9.3) - 0.5) * 0.55 + (0.45 - groundRelief) * 0.9) * uSnowBreak * thin;
        float breakW = max(fwidth(broken), 0.2);
        // (and past its end a dusting powders the turf)
        float dusted = max(smoothstep(-breakW, breakW, broken), 0.3 * smoothstep(-0.8, 0.1, broken) * smoothstep(0.55, 0.85, groundRelief * 0.6 + vNoise(vWPos.xz * 17.0) * 0.6));
        float s = up * mix(dusted, smoothstep(e - driftW, e + driftW, drift), step(0.5, onBank));
        // how far outside its edge (blocks)
        float off = (e - drift) / max(fwidth(drift), 1e-5) * length(fwidth(vWPos.xz));
        // subtle ambient contact shadow cast onto grass/sand immediately outside the raised snow rim
        float rimAO = mix(up * (1.0 - smoothstep(0.0, uSnowRim, off)), smoothstep(e - driftW, e + driftW, drift) * (1.0 - smoothstep(0.0, uSnowRim * 0.7, down - hang)), step(0.5, onBank)) * (1.0 - s) * min(1.0, uSnow * 1.8);
        diffuseColor.rgb *= 1.0 - rimAO * uSnowRimShadow;
        // crisp clean white top with cool periwinkle subsurface tint along the thin rounded rim
        float thick = smoothstep(e, e + uSnowEdge * 1.1, drift);
        float grain = 0.96 + 0.04 * vNoise(vWPos.xz * 7.5);
        // hollows of the drifts are bluer than their crests
        float swellS = vNoise(vWPos.xz * 0.7) * 0.6 + vNoise(vWPos.xz * 1.9 + 3.0) * 0.4;
        vec3 snow = uSnowColor * grain * mix(vec3(0.8, 0.88, 1.0), vec3(1.0), thick) * mix(vec3(0.84, 0.9, 1.0), vec3(1.0), smoothstep(0.25, 0.7, swellS));
        // rain turns its thin rim into grey slush
        snow = mix(snow, vec3(0.46, 0.5, 0.55), uWetness * (1.0 - thick) * 0.55);
        // what hangs on a bank is a little bluer: the edge shows
        snow *= mix(vec3(1.0), vec3(0.84, 0.9, 0.98), onBank * smoothstep(0.0, 0.12, down));
        // fine delicate view-dependent micro-sparkles on sunlit snow (off when uSnowGlint == 0 on Low)
        float glint = 0.0;
        if (uSnowGlint > 0.0) {
          vec2 cell = floor(vWPos.xz * 78.0);
          float g = vHash(cell + 0.37);
          float tw = fract(g * 7.31 + dot(normalize(vViewPosition), vec3(4.3, 3.1, 3.7)));
          glint = step(0.986, g) * smoothstep(0.88, 1.0, tw) * thick;
        }
        diffuseColor.rgb = mix(diffuseColor.rgb, min(snow * (1.0 + glint * uSnowGlint * 0.42), vec3(1.32)), s);
        // soft drifts on it, for the low sun to find
        groundRelief = mix(groundRelief, swellS * 3.4 + vNoise(vWPos.xz * 4.3 + 1.0) * 0.4 + thick * 0.8 + onBank * smoothstep(0.0, 0.16, hang - down) * 0.9, s);
        snowFactor = s;
        puddle *= 1.0 - s;
        damp = mix(damp, uWetness * (1.0 - thick) * 0.6, s);
      }`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
      // snow bounces sky light softly into its own shadows: crisp cool sky-blue instead of dark grey
      if (snowFactor > 0.0) {
        reflectedLight.indirectDiffuse += vec3(0.02, 0.035, 0.07) * snowFactor * diffuseColor.rgb;
      }
      // a puddle mirrors the sky itself, however dim the light that falls on it
      if (puddle > 0.0) reflectedLight.indirectDiffuse += uPuddleSky * (puddle * 0.07);
      // wet sand ribbon right above the waterline catches warm low-angle sunlight sheen
      #if NUM_DIR_LIGHTS > 0
        if (vWet.y > 0.04 && vWet.x <= 0.02 && snowFactor < 0.5) {
          vec3 wetH = normalize(directLight.direction + normalize(vViewPosition));
          float wetSpec = pow(max(0.0, dot(normal, wetH)), 42.0) * vWet.y * (1.0 - uIce);
          reflectedLight.directDiffuse += directLight.color * (wetSpec * 0.12);
        }
        if (puddle > 0.0) {
          vec3 pudH = normalize(directLight.direction + normalize(vViewPosition));
          reflectedLight.directDiffuse += directLight.color * (pow(max(0.0, dot(normal, pudH)), 120.0) * puddle * 0.5);
        }
        if (damp > 0.0 && uWeatherDetail > 0.5) {
          // soaked earth shines: grains of it catch the sun
          vec3 dampH = normalize(directLight.direction + normalize(vViewPosition));
          reflectedLight.directDiffuse += directLight.color * (pow(max(0.0, dot(normal, dampH)), 26.0) * damp * uWetSheen * 0.22);
        }
      #endif
      vec3 groundUp = inverseTransformDirection(normal, viewMatrix);
      if (damp > 0.0 && uWeatherDetail > 0.5) reflectedLight.indirectDiffuse += uPuddleSky * (pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0) * damp * uWetSheen * 0.35);
      ${lampLight('vWPos', 'groundUp', '(max(puddle, damp * 0.5) * 1.2)')}`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
      if (snowFactor > 0.0 && uSnowRelief > 0.0) {
        // the low sun rakes over its ripples
        float waveAt = snowWaves(vWPos.xz);
        vec2 slope = vec2(snowWaves(vWPos.xz + vec2(0.3, 0.0)) - waveAt, snowWaves(vWPos.xz + vec2(0.0, 0.3)) - waveAt) / 0.3;
        normal = normalize(normal - (viewMatrix * vec4(slope.x, 0.0, slope.y, 0.0)).xyz * (uSnowRelief * snowFactor));
      }
      if (uDetailBump > 0.0) {
        // the material's light and shade as relief: blades and grains catch the low sun
        vec2 dh = vec2(dFdx(groundRelief), dFdy(groundRelief)) * uDetailBump;
        vec3 sx = normalize(dFdx(-vViewPosition));
        vec3 sy = normalize(dFdy(-vViewPosition));
        vec3 r1 = cross(sy, normal);
        vec3 r2 = cross(normal, sx);
        float det = dot(sx, r1) * faceDirection;
        normal = normalize(abs(det) * normal - sign(det) * (dh.x * r1 + dh.y * r2));
      }`,
      )
  }
  mat.customProgramCacheKey = () => 'terrain-round'
  return stylize(mat)
}

export function createWaterMaterial(): MeshStandardMaterial {
  // physical: the sun glints off the waves and the sky shows in it (`envMap`, set by the renderer)
  const mat = new MeshStandardMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: DoubleSide, roughness: 0.055, metalness: 0 })
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, terrainUniforms, waterUniforms, { uTime: styleUniforms.uTime })
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute float detail;\nattribute vec2 wetness;\nvarying float vShore;\nvarying float vDepth;\nvarying vec3 vWPos;\nvarying vec3 vWNormal;',
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvShore = detail;\nvDepth = wetness.x;\nvWPos = (modelMatrix * vec4(position, 1.0)).xyz;\nvWNormal = normal;',
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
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
        uniform vec3 uFoamColor;
        uniform float uWaveScale;
        uniform float uWaveStrength;
        uniform float uTime;
        uniform float uWind;
        varying vec3 vWPos;
        varying vec3 vWNormal;
        float wHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float wNoise(vec2 p) {
          vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(wHash(i), wHash(i + vec2(1, 0)), f.x), mix(wHash(i + vec2(0, 1)), wHash(i + vec2(1, 1)), f.x), f.y);
        }
        /** Rings of rain drops on the water: one at a time per cell, some cells resting in a light rain. */
        float rainRing(vec2 p, float t) {
          vec2 c = floor(p);
          float h = wHash(c + 2.7);
          float life = fract(t * (0.7 + 0.5 * h) + h * 17.0);
          vec2 at = 0.4 + 0.2 * vec2(wHash(c + 5.1), wHash(c + 8.3));
          float r = 1.0 - smoothstep(0.015, 0.06, abs(length(fract(p) - at) - life * 0.36));
          return r * (1.0 - life) * step(wHash(c + 11.9), 0.3 + uRain * 0.45);
        }
        /** Height of the waves: two layers drifting apart, and a finer chop. */
        float waveH(vec2 q, float t) {
          return wNoise(q + vec2(t * 0.11, t * 0.07)) * 0.6 + wNoise(q * 1.9 - vec2(t * 0.09, -t * 0.12)) * 0.3 + wNoise(q * 4.3 + vec2(-t * 0.2, t * 0.17)) * 0.1;
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `// (the colour says how far the water stands over the ground at its edge)
        vec3 emissiveAccum = vec3(0.0);
        float foam = 0.0;
        float ice = 0.0;
        {
          vec2 q = vWPos.xz;
          float t = uTime;
          float top = step(0.5, vWNormal.y);
          // the colour by depth: turquoise over the shallows, the bed showing through, deep blue further out
          float deep = smoothstep(0.0, uClarity, vDepth);
          float swell = wNoise(q * 0.35 + vec2(t * 0.05, t * 0.03)) * 0.6 + wNoise(q * 0.9 - vec2(t * 0.07, -t * 0.04)) * 0.4;
          vec3 col = mix(uWaterShallow, uWaterDeep, deep) * (0.92 + 0.16 * swell);
          float alpha = mix(uShallowAlpha, uDeepAlpha, deep);
          // foam: organic broken frothy tongues and lacy patches lapping at the shore (never a uniform ring)
          vec2 warp = vec2(wNoise(q * 1.4 + vec2(t * 0.16, -t * 0.12)), wNoise(q * 1.4 + vec2(-t * 0.13 + 7.1, t * 0.18))) - 0.5;
          vec2 fq = q + warp * 0.65;
          float frothA = wNoise(fq * 3.8 + vec2(t * 0.24, -t * 0.18));
          float frothB = wNoise(fq * 8.4 - vec2(t * 0.31, t * 0.22) + 4.2);
          // lacy web breakup: frothy pockets rather than solid paint
          float lace = smoothstep(0.36, 0.72, frothA * 0.62 + frothB * 0.38);
          float shoreD = min(vDepth, (1.0 - smoothstep(0.2, 0.52, vShore)) * uFoamWidth * 3.2);
          // uneven ragged edge that ebbs and swells slowly with the tide
          float tide = sin(t * 1.15 + wNoise(q * 0.45) * 6.28) * 0.14 * uFoamWidth;
          float edgeMask = 1.0 - smoothstep(uFoamWidth * 0.08, uFoamWidth * 0.95, shoreD + tide + (frothA - 0.5) * uFoamWidth * 1.15);
          // secondary lapping wavelets further out, broken into arcs
          float near = 1.0 - smoothstep(uFoamWidth * 0.15, uFoamWidth * 4.2, shoreD);
          float waveBand = smoothstep(0.76, 0.94, fract(shoreD * 2.1 + t * 0.26 + wNoise(q * 0.6) * 0.9)) * near;
          float outerLace = smoothstep(0.48, 0.78, frothA * 0.5 + frothB * 0.5);
          foam = clamp(edgeMask * (0.06 + 0.94 * lace) + waveBand * outerLace * 0.95, 0.0, 1.0) * uFoam * top * (1.0 - smoothstep(0.54, 0.64, vShore));
          // falls: white water running down in strands
          float fall = 1.0 - smoothstep(0.3, 0.75, vWNormal.y);
          if (fall > 0.0) {
            float side = abs(vWNormal.x) > abs(vWNormal.z) ? q.y : q.x;
            float strand = wNoise(vec2(side * 5.0, vWPos.y * 1.1 + t * 2.6)) * 0.6 + wNoise(vec2(side * 13.0 + 4.0, vWPos.y * 2.2 + t * 4.2)) * 0.4;
            col = mix(col, uWaterShallow, fall);
            foam = max(foam, fall * smoothstep(0.42, 0.78, strand) * 0.5);
            alpha = max(alpha, fall * 0.9);
          }
          col = mix(col, uFoamColor, foam);
          alpha = mix(alpha, 0.92, foam);
          // subtle Fresnel brightening toward sky-turquoise at shallow viewing angles
          float ndv = clamp(dot(normalize(vViewPosition), normalize((viewMatrix * vec4(vWNormal, 0.0)).xyz)), 0.0, 1.0);
          float fres = pow(1.0 - ndv, 3.0) * (1.0 - foam) * top;
          col = mix(col, mix(uWaterShallow, vec3(0.88, 0.96, 1.0), 0.55), fres * 0.32);
          if (uRain > 0.0) {
            float rings = (rainRing(q * 1.7, t) + rainRing(q * 2.6 + 3.7, t + 0.4) * 0.7) * top * (1.0 - foam);
            col = mix(col, vec3(0.85, 0.94, 0.97), min(rings * 0.5, 0.5));
            alpha = min(1.0, alpha + rings * 0.2);
          }
          // winter: ice from the banks out, a ragged edge, frosty and nearly opaque
          if (uIce > 0.0) {
            float edge = vShore + (wNoise(q * 0.9) - 0.5) * 0.25 + (wNoise(q * 3.1) - 0.5) * 0.08;
            float line = 0.64 - uIce * 0.55;
            float w = max(fwidth(edge) * 0.75, 1e-4);
            ice = top * smoothstep(line - w, line + w, edge);
            // clear blue glass, the bed showing through; a white rim where it ends, pale cracks and clouds of frost
            float rim = 1.0 - smoothstep(0.0, 0.05, edge - line);
            float crackA = abs(wNoise(q * 1.3 + 3.1) - 0.5);
            float crackB = abs(wNoise(q * 2.9 + 8.7) - 0.5);
            float crack = max(1.0 - smoothstep(0.0, 0.016, crackA), (1.0 - smoothstep(0.0, 0.012, crackB)) * 0.5);
            float cloud = smoothstep(0.5, 0.85, wNoise(q * 0.8 + 1.7) * 0.7 + wNoise(q * 5.0) * 0.3);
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
            float star = step(0.55, big) * smoothstep(0.035 + big * 0.03, 0.0, d) * twinkle;
            emissiveAccum = vec3(1.0, 0.95, 0.82) * star * uStars * top * (1.0 - ice) * (1.0 - foam);
          }
          // thin as glass where it runs out over the sand, gone where the sand comes through
          alpha *= mix(1.0, vColor.r * vColor.r * (3.0 - 2.0 * vColor.r), top);
          diffuseColor.rgb *= col;
          diffuseColor.a *= alpha;
        }`,
      )
      // foam is matte, ice a dull mirror
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(mix(roughnessFactor, 0.85, foam), 0.22, ice);')
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        if (vWNormal.y > 0.5 && uWaveStrength > 0.0) {
          // the waves' slopes (finite differences), into view space: glints dance on them
          vec2 q = vWPos.xz * uWaveScale;
          const float e = 0.08;
          float h0 = waveH(q, uTime);
          vec2 g = vec2(waveH(q + vec2(e, 0.0), uTime) - h0, waveH(q + vec2(0.0, e), uTime) - h0) / e;
          // the weather's wind (1 = a light breeze) roughens them
          float ws = uWaveStrength * (0.6 + 0.4 * uWind) * (1.0 - foam) * (1.0 - ice * 0.9);
          vec3 nw = normalize(vec3(-g.x * ws, 1.0, -g.y * ws));
          normal = normalize((viewMatrix * vec4(nw, 0.0)).xyz);
        }`,
      )
      // stars glow by themselves (night light doesn't dim them)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += emissiveAccum;')
      // the sky picture is for the mirror only: the sky's light on the water already comes from the light probe
      .replace('#include <lights_fragment_maps>', ShaderChunk.lights_fragment_maps.replace('iblIrradiance += getIBLIrradiance( geometryNormal );', ''))
  }
  mat.customProgramCacheKey = () => 'water-round'
  return stylize(mat)
}
