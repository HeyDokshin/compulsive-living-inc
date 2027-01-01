import type { SceneUniforms } from './SceneUniforms'
import { MeshLambertMaterial, type Texture } from 'three'
import { SHEEN_GLSL } from './sheen'
import { stylize } from './style'

/**
 * The material of soft and glossy things (worn things, insects, what has a weave): Lambert with vertex colours, a gentle
 * rim of light, a highlight by how glossy each colour is, and the relief of its cloth. How skinned characters catch the
 * light is told by the same knobs (`plush`), but drawn by `skinSurface.ts`.
 */

/** How plush characters catch the light (from `render.characters`; shared by every character material). */
export const createPlushUniforms = () => ({
  /** Soft rim at the edges, always on. */
  uRim: { value: 0.28 },
  /** Extra rim from the sun behind the character: light glowing through the fuzz. */
  uRimBack: { value: 0.35 },
  /** Highlight running along fur and hair strands. */
  uSheen: { value: 0.35 },
  /** Relief of the weave (knit, denim…) close up. */
  uBump: { value: 0.6 },
  /** How deep the shade lies on the side turned from the sun and under the figure's own shadow. */
  uShade: { value: 0.45 },
  /** How much more of the light around a skinned character takes than a wall would. */
  uFill: { value: 0.6 },
  /** Skinned characters (`skinLight.ts`): the share of that light at the feet, and how much more of it nearly black things take; the edge on the side of the sun, and of a lamp. */
  uFillFeet: { value: 0.45 },
  uFillDark: { value: 3 },
  uRimSun: { value: 0.5 },
  uRimLamp: { value: 0.5 },
  /** …and the sun shining through their ears. */
  uEarGlow: { value: 0.6 },
  /** How far the wind combs their fur now (0 in a room: set once a frame, see `ModelLibrary.updateFur`). */
  uFurWind: { value: 0 },
})

const PLUSH_DECLS = `
uniform float uRim;
uniform float uRimBack;
uniform float uBump;
uniform float uShade;
${SHEEN_GLSL}`

/** The sun as it reaches this point, shadow included (none: no light, pointing up). Sets `sunDir`, `sunCol`. */
const SUN_AFTER_LIGHTS = `#include <lights_fragment_begin>
  vec3 sunDir = vec3(0.0, 1.0, 0.0);
  vec3 sunCol = vec3(0.0);
  vec3 sunFull = vec3(0.0);
  #if NUM_DIR_LIGHTS > 0
    // after the light loops, directLight is the last directional light with its shadow applied
    sunDir = directLight.direction;
    sunCol = directLight.color;
    sunFull = directionalLights[0].color;
  #endif
`

/**
 * Tactile plush, velvet, subsurface warm scatter, crease AO & per-zone specular highlight:
 * - soft Charlie-style grazing fuzz rim + backlit sunlit halo (felt/wool silhouette);
 * - warm peach subsurface wrap across the terminator so dolls/muzzles never look cold grey;
 * - deeper shade on the side turned from the sun and under the figure's own shadow, so its form reads;
 * - subtle screen-space curvature crease shade in folds, collars, pockets & boot soles;
 * - GGX-lite specular driven by per-vertex `vGloss` (matte wool vs semi-gloss leather vs glossy rubber/metal/nose).
 */
const RIM = `
  {
    vec3 rimV = normalize(vViewPosition);
    float ndv = clamp(dot(normal, rimV), 0.0, 1.0);
    float ndl = dot(normal, sunDir);
    float rim = pow(1.0 - ndv, 2.5);
    float velvet = pow(1.0 - ndv, 3.8) * (1.0 - glossVal * 0.75);
    float back = pow(clamp(dot(-rimV, sunDir), 0.0, 1.0), 1.85);
    float wrap = max(0.0, (ndl + 0.45) / 1.45) * (1.0 - max(0.0, ndl));
    // subtle crease darkening in sharp folds (lapels, cuffs, pockets, boot welts)
    float curv = clamp(length(fwidth(normal)) * 1.35, 0.0, 0.22);
    outgoingLight *= 1.0 - curv * 0.55;
    // the far side and what the figure shadows on itself lie in deeper shade (sheen.ts)
    float form = sheenFormOf(ndl, sunCol, sunFull, uShade);
    outgoingLight *= form;
    // warm subsurface bounce + grazing felt fuzz
    vec3 sssTint = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.18, 0.94, 0.86) + vec3(0.05, 0.015, 0.01), 0.55 * (1.0 - glossVal));
    outgoingLight += sssTint * sunCol * (wrap * 0.28);
    // (as bright as the sky and the sun are, in the thing's own colour: a white edge of its own was a halo, day and night)
    vec3 sky = min(irradiance * RECIPROCAL_PI, vec3(1.0));
    float reached = clamp(dot(sunCol, vec3(1.0)) / max(1e-4, dot(sunFull, vec3(1.0))), 0.0, 1.0);
    outgoingLight += mix(diffuseColor.rgb, vec3(1.0, 0.98, 0.95), 0.1) * (rim * (sky * uRim + sunFull * (back * uRimBack * (0.12 + 0.3 * reached))) + sky * (velvet * 0.14));
    // crisp specular highlight on leather boots, raincoats, glasses, brass buttons & wet noses
    // (glaze and glass: the same, with a clean-edged spark on top — sheen.ts)
    if (glossVal > 0.02) {
      vec3 hv = normalize(sunDir + rimV);
      float ndh = max(0.0, dot(normal, hv));
      float fres = pow(1.0 - ndv, 4.0) * glossVal * (0.16 + 0.2 * sheenGlaze(glossVal));
      outgoingLight += sunCol * sheenHighlight(glossVal, ndh, ndl) + vec3(fres);
    }
    // cloth: no highlight, a wide soft nap towards its edges where the sun reaches
    outgoingLight += mix(diffuseColor.rgb, vec3(1.0, 0.98, 0.95), 0.35) * sunCol * sheenFuzz(glossVal, ndv, ndl);
  }
`

/**
 * Fabric detail on a part: up to three procedural materials (detail textures around 0.5), mapped
 * from three sides in the part's own space (no UVs needed) and weighted per vertex by the
 * geometry's `fabric` attribute (one weight per slot, from the palette character painted there).
 */
export interface FabricSlots {
  uMat0: { value: Texture }
  uMat1: { value: Texture }
  uMat2: { value: Texture }
  /** Tiles per voxel. */
  uMatScale: { value: number }
  /** How strongly the weave shows (0…1). */
  uMatStrength: { value: number }
  /** 1: shown at every distance (leaves); 0: grows in with the zoom (clothes). */
  uMatAlways: { value: number }
  uClothSlots: { value: [number, number, number] }
  uClothGrain: { value: [number, number, number] }
  uClothFolds: { value: number }
}

/** A rare pattern laid over a model: a motif mask from a material, in one color. */
export interface PatternUniforms {
  uPat: { value: Texture }
  uPatColor: { value: [number, number, number] }
  /** Tiles per voxel. */
  uPatScale: { value: number }
}

export const PATTERN_DECLS = `
uniform sampler2D uPat;
uniform vec3 uPatColor;
uniform float uPatScale;
`
/** Expects `vMatPos` and `vObjNormal`; `PATTERN_ON`: how much of it lies here, if not everywhere. */
export const PATTERN_SAMPLE = `
  #ifndef PATTERN_ON
  #define PATTERN_ON 1.0
  #endif
  {
    vec3 tw2 = pow(abs(normalize(vObjNormal)), vec3(4.0));
    tw2 /= (tw2.x + tw2.y + tw2.z + 1e-5);
    vec3 pp = vMatPos * uPatScale;
    float m = texture2D(uPat, pp.zy).r * tw2.x + texture2D(uPat, pp.xz).r * tw2.y + texture2D(uPat, pp.xy).r * tw2.z;
    diffuseColor.rgb = mix(diffuseColor.rgb, uPatColor, smoothstep(0.35, 0.65, m) * 0.92 * PATTERN_ON);
  }
`

const FABRIC_DECLS = `
uniform sampler2D uMat0;
uniform sampler2D uMat1;
uniform sampler2D uMat2;
uniform float uMatScale;
uniform float uMatStrength;
uniform float uMatFade;
uniform float uMatAlways;
uniform vec3 uClothSlots, uClothGrain;
uniform float uClothFolds;
varying vec3 vFabric;
varying vec3 vMatPos;
varying vec3 vClothDirection;
vec3 tri3(sampler2D t, vec3 p, vec3 w, vec3 dx, vec3 dy) {
  return textureGrad(t,p.zy,dx.zy,dy.zy).rgb*w.x + textureGrad(t,p.xz,dx.xz,dy.xz).rgb*w.y + textureGrad(t,p.xy,dx.xy,dy.xy).rgb*w.z;
}
`
const FABRIC_SAMPLE = `
  float matFade = max(uMatFade, uMatAlways);
  vec3 mp = vMatPos * uMatScale;
  vec3 matDx = dFdx(mp), matDy = dFdy(mp);
  float matPixel = max(length(matDx), length(matDy));
  float clothMask = clamp(dot(uClothSlots, vFabric), 0.0, 1.0);
  float weaveFade = 1.0 - smoothstep(0.20, 0.83, matPixel);
  vec3 fabricWeight = vFabric * mix(vec3(1.0), vec3(weaveFade), uClothSlots);
  float along = dot(vObjPos, uClothGrain);
  vec3 across = vObjPos - along * uClothGrain;
  float foldPhase = 1.2 * dot(across, vec3(0.93,0.82,0.68)) + 0.52 * sin(along * 0.65);
  float fold = sin(foldPhase) * (1.0 - smoothstep(0.7, 2.7, fwidth(foldPhase)));
  fold *= uClothFolds * clothMask * (0.58 + 0.42 * sin(along * 0.43 + 1.1));
  float fabricH = 0.5;
  if (matFade > 0.001) {
    float fSum = fabricWeight.x + fabricWeight.y + fabricWeight.z;
    if (fSum > 0.001) {
      vec3 tw = pow(abs(normalize(vObjNormal)), vec3(4.0));
      tw /= (tw.x + tw.y + tw.z + 1e-5);
      float rest = max(0.0, 1.0 - fSum);
      vec3 detail = vec3(0.5) * rest;
      if (fabricWeight.x > 0.001) detail += tri3(uMat0, mp, tw, matDx, matDy) * fabricWeight.x;
      if (fabricWeight.y > 0.001) detail += tri3(uMat1, mp, tw, matDx, matDy) * fabricWeight.y;
      if (fabricWeight.z > 0.001) detail += tri3(uMat2, mp, tw, matDx, matDy) * fabricWeight.z;
      diffuseColor.rgb *= mix(vec3(1.0), detail * 2.0, matFade * uMatStrength);
      fabricH = dot(detail, vec3(0.333));
    }
  }
  diffuseColor.rgb *= 1.0 + 0.12 * fold;
`
const CLOTH_NAP = `
  if (clothMask > 0.001) {
    vec3 clothAxis = normalize(vClothDirection + vec3(1e-6));
    vec3 tangent = clothAxis - dot(clothAxis,normal) * normal;
    tangent /= max(1.0e-3,length(tangent));
    vec3 eye = normalize(vViewPosition);
    float grazing = pow(1.0 - max(0.0,dot(normal,eye)),1.6);
    float back = smoothstep(-0.1,0.85,-dot(eye,sunDir));
    float nap = pow(max(0.0,1.0-abs(dot(tangent,normalize(sunDir+eye+vec3(1e-5))))),2.0);
    outgoingLight += sqrt(max(diffuseColor.rgb,vec3(0.0))) * sunCol * (clothMask * grazing * back * (0.035 + 0.19 * nap));
  }
`
/**
 * The weave in relief: the detail's brightness as a height over the surface, turned into a tilted
 * normal from its screen-space slope (no normal maps, no tangents).
 */
const FABRIC_BUMP = `#include <normal_fragment_maps>
  {
    float bh = ((fabricH - 0.5) * matFade * uMatStrength * 0.02 + 0.007 * fold) * uBump;
    vec2 dh = vec2(dFdx(bh), dFdy(bh));
    vec3 dpx = dFdx(-vViewPosition);
    vec3 dpy = dFdy(-vViewPosition);
    vec3 r1 = cross(dpy, normal);
    vec3 r2 = cross(normal, dpx);
    float det = dot(dpx, r1);
    vec3 grad = sign(det) * (dh.x * r1 + dh.y * r2);
    if (abs(det) > 1e-10) normal = normalize(abs(det) * normal - grad);
  }
`

/** With `fabric`, the weave of its cloth; with `pattern`, a rare motif over it. */
export function createCharacterMaterial(uniforms: SceneUniforms, fabric?: FabricSlots, pattern?: PatternUniforms): MeshLambertMaterial {
  const mat = new MeshLambertMaterial({ vertexColors: true, userData: { shared: true } })
  const mapped = !!fabric || !!pattern
  mat.onBeforeCompile = (shader) => {
    if (fabric) Object.assign(shader.uniforms, fabric, uniforms.fabric)
    if (pattern) Object.assign(shader.uniforms, pattern)
    Object.assign(shader.uniforms, uniforms.plush)
    // where surface patterns are read: the part's own space, shifted per instance so that every
    // copy of a thing (each tree, each chair) shows its own piece of the pattern
    const matPos = `
      vec3 instShift = vec3(0.0);
      #ifdef USE_INSTANCING
        instShift = instanceMatrix[3].xyz * 7.31;
      #endif
      vMatPos = position + instShift;`
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\n' +
          'attribute float gloss;\nvarying float vGloss;\n' +
          (mapped ? 'varying vec3 vObjPos;\nvarying vec3 vObjNormal;\nvarying vec3 vMatPos;\n' : '') +
          (fabric ? 'attribute vec3 fabric;\nuniform vec3 uClothGrain;\nvarying vec3 vFabric, vClothDirection;' : ''),
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n' +
          'vGloss = gloss;\n' +
          (mapped ? 'vObjPos = position; vObjNormal = normal;' + matPos : '') +
          (fabric
            ? `vFabric = fabric;
            vec3 grain = uClothGrain;
            #ifdef USE_INSTANCING
              grain = mat3(instanceMatrix) * grain;
            #endif
            vClothDirection = mat3(viewMatrix * modelMatrix) * grain;`
            : ''),
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\n' +
          PLUSH_DECLS +
          'varying float vGloss;\n' +
          (mapped ? 'varying vec3 vObjPos;\nvarying vec3 vObjNormal;\n' : '') +
          (fabric ? FABRIC_DECLS : mapped ? 'varying vec3 vMatPos;\n' : '') +
          (pattern ? PATTERN_DECLS : ''),
      )
      .replace(
        '#include <color_fragment>',
        '#include <color_fragment>\nfloat glossVal = vGloss;\n' + (fabric ? FABRIC_SAMPLE : '') + (pattern ? PATTERN_SAMPLE : ''),
      )
      .replace('#include <normal_fragment_maps>', fabric ? FABRIC_BUMP : '#include <normal_fragment_maps>')
      .replace('#include <lights_fragment_begin>', SUN_AFTER_LIGHTS)
      .replace('#include <opaque_fragment>', RIM + (fabric ? CLOTH_NAP : '') + '#include <opaque_fragment>')
  }
  mat.customProgramCacheKey = () => `character:${fabric ? 'fabric' : ''}:${pattern ? 'pattern' : ''}`
  return stylize(uniforms, mat)
}
