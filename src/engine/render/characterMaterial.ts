import type { SceneUniforms } from './SceneUniforms'
import { AlwaysStencilFunc, MeshLambertMaterial, ReplaceStencilOp, Vector4, type Texture } from 'three'
import { SHEEN_GLSL } from './sheen'
import { stylize } from './style'
import { WIND_DELAY, WIND_DIR } from './wind'

/**
 * Materials for round characters:
 * - the body: soft Lambert with vertex colors and a gentle rim light (plush, never plastic);
 * - fur and hair: the same surface drawn again as thin shells pushed out along the normals, each
 *   shell keeping only the cross-sections of strands (a 3D strand pattern), so a few shells read as
 *   real fluff; strands droop with gravity, sway a little and are darker at the roots;
 * - a face: a 2D picture (eyes, brows, mouth — drawn by a plugin) projected onto the front of the head,
 *   so expressions are crisp at any zoom and follow the round surface.
 */

/** Shared by every character material: updated once a frame by the model library. */
export const createFurUniforms = () => ({
  /** Shells actually drawn (fewer when the camera is far). */
  uFurShells: { value: 0 },
  /** 0…1: fur grows in as the camera comes closer, so detail never pops. */
  uFurFade: { value: 0 },
})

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
uniform float uSheen;
uniform float uBump;
uniform float uShade;
uniform float uFill;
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

/** The tone of fur at its roots (and of the skin between them) and at its tips, on its own colour. */
const FUR_ROOT = 'vec3(0.86, 0.83, 0.81)'
const FUR_TIP = 'vec3(1.1, 1.09, 1.06)'
/** From this much `fur` hairs begin, from this much they stand as close as they can. */
const FUR_EDGE = '0.04, 0.2'

export interface FurLook {
  /** Strand length (voxels). */
  length: number
  /** Strands per voxel along each axis. */
  density: number
  /** How much the tips hang down (0 = straight out). */
  droop: number
  /** Thickness of a strand at its root (0…1 of its cell). */
  thickness: number
}

/** A face picture on the front of a head (voxel units, relative to the part's pivot). */
export interface FaceUniforms {
  uFace: { value: Texture | null }
  /** Center x, y and size w, h of the face area on the front. */
  uFaceRect: { value: Vector4 }
  /** Surfaces in front of this z (pointing forward) get the face. */
  uFaceFront: { value: number }
  uFaceOn: { value: number }
  /** The picture the face is fading from, and how far the fade is (1 = only the new one). */
  uFacePrev: { value: Texture | null }
  uFaceMix: { value: number }
}

export function createFaceUniforms(cx: number, cy: number, w: number, h: number, front: number): FaceUniforms {
  return {
    uFace: { value: null },
    uFaceRect: { value: new Vector4(cx, cy, w, h) },
    uFaceFront: { value: front },
    uFaceOn: { value: 0 },
    uFacePrev: { value: null },
    uFaceMix: { value: 1 },
  }
}

const FACE_DECLS = `
uniform sampler2D uFace;
uniform vec4 uFaceRect;
uniform float uFaceFront;
uniform float uFaceOn;
uniform sampler2D uFacePrev;
uniform float uFaceMix;
varying vec3 vObjPos;
varying vec3 vObjNormal;
`
/** Alpha of the face picture at this point of the surface (0 off the face). Sets `faceColor`. */
const FACE_SAMPLE = `
  vec4 faceColor = vec4(0.0);
  if (uFaceOn > 0.5 && vObjNormal.z > 0.15 && vObjPos.z > uFaceFront) {
    vec2 fuv = (vObjPos.xy - uFaceRect.xy) / uFaceRect.zw + 0.5;
    if (fuv.x > 0.0 && fuv.x < 1.0 && fuv.y > 0.0 && fuv.y < 1.0) {
      faceColor = texture2D(uFace, fuv);
      if (uFaceMix < 1.0) faceColor = mix(texture2D(uFacePrev, fuv), faceColor, uFaceMix);
      // fade out where the head turns away from the front
      faceColor.a *= smoothstep(0.15, 0.45, vObjNormal.z);
    }
  }
`

/**
 * Tactile plush, velvet, subsurface warm scatter, crease AO & per-zone specular highlight:
 * - soft Charlie-style grazing fuzz rim + backlit sunlit halo (felt/wool silhouette);
 * - warm peach subsurface wrap across the terminator so dolls/muzzles never look cold grey;
 * - deeper shade on the side turned from the sun and under the figure's own shadow, so its form reads;
 * - subtle screen-space curvature crease shade in folds, collars, pockets & boot soles;
 * - GGX-lite specular driven by per-vertex `vGloss` (matte wool vs semi-gloss leather vs glossy rubber/metal/nose).
 */
const rimOf = (figure: boolean) => `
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
    // the far side and what the figure shadows on itself lie in deeper shade (\`sheen.ts\`)
    float form = sheenFormOf(ndl, sunCol, sunFull, uShade);
    ${
      // (someone's face stays readable in its own shade: what the ground and the grass give back lights it, and the
      // shade is warm, as on skinned characters — \`skinSurface.ts\`)
      figure
        ? `outgoingLight += reflectedLight.indirectDiffuse * (uFill * (0.55 + 0.45 * ndv));
    outgoingLight *= vec3(1.0) - (1.0 - form) * vec3(0.4, 0.56, 0.58);`
        : 'outgoingLight *= form;'
    }
    // warm subsurface bounce + grazing felt fuzz
    vec3 sssTint = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.18, 0.94, 0.86) + vec3(0.05, 0.015, 0.01), 0.55 * (1.0 - glossVal));
    outgoingLight += sssTint * sunCol * (wrap * 0.28);
    // (as bright as the sky and the sun are, in the thing's own colour: a white edge of its own was a halo, day and night)
    vec3 sky = min(irradiance * RECIPROCAL_PI, vec3(1.0));
    float reached = clamp(dot(sunCol, vec3(1.0)) / max(1e-4, dot(sunFull, vec3(1.0))), 0.0, 1.0);
    outgoingLight += mix(diffuseColor.rgb, vec3(1.0, 0.98, 0.95), 0.1) * (rim * (sky * uRim + sunFull * (back * uRimBack * (0.12 + 0.3 * reached))) + sky * (velvet * 0.14));
    // crisp specular highlight on leather boots, raincoats, glasses, brass buttons & wet noses
    // (glaze and glass: the same, with a clean-edged spark on top — \`sheen.ts\`)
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

/**
 * The body of a round character; with `face`, the face picture is painted on it; with `fabric`, the weave of its clothes.
 * `figure`: someone's body (not a thing made the same way): its light is a face's, and where fur grows (`fur` per vertex)
 * the skin is as deep in tone as the roots over it — lighter, it was peppered with them.
 */
export function createCharacterMaterial(
  uniforms: SceneUniforms,
  face?: FaceUniforms,
  fabric?: FabricSlots,
  pattern?: PatternUniforms,
  figure = false,
): MeshLambertMaterial {
  const mat = new MeshLambertMaterial({ vertexColors: true, userData: { shared: true } })
  const local = !!face || !!fabric || !!pattern
  const mapped = !!fabric || !!pattern
  mat.onBeforeCompile = (shader) => {
    if (face) Object.assign(shader.uniforms, face)
    if (fabric) Object.assign(shader.uniforms, fabric, uniforms.fabric)
    if (pattern) Object.assign(shader.uniforms, pattern)
    Object.assign(shader.uniforms, uniforms.plush)
    if (figure) shader.uniforms.uFurFade = uniforms.fur.uFurFade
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
          (figure ? 'attribute float fur;\nuniform float uFurFade;\nvarying float vUnderFur;\n' : '') +
          (local ? 'varying vec3 vObjPos;\nvarying vec3 vObjNormal;\n' : '') +
          (mapped ? 'varying vec3 vMatPos;\n' : '') +
          (fabric ? 'attribute vec3 fabric;\nuniform vec3 uClothGrain;\nvarying vec3 vFabric, vClothDirection;' : ''),
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n' +
          'vGloss = gloss;\n' +
          (figure ? `vUnderFur = smoothstep(${FUR_EDGE}, fur) * uFurFade;\n` : '') +
          (local ? 'vObjPos = position; vObjNormal = normal;' : '') +
          (mapped ? matPos : '') +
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
          (figure ? 'varying float vUnderFur;\n' : '') +
          (face ? FACE_DECLS : local ? 'varying vec3 vObjPos;\nvarying vec3 vObjNormal;\n' : '') +
          (fabric ? FABRIC_DECLS : mapped ? 'varying vec3 vMatPos;\n' : '') +
          (pattern ? PATTERN_DECLS : ''),
      )
      .replace(
        '#include <color_fragment>',
        '#include <color_fragment>\n' +
          'float glossVal = vGloss;\n' +
          (fabric ? FABRIC_SAMPLE : '') +
          (pattern ? PATTERN_SAMPLE : '') +
          (figure ? `diffuseColor.rgb *= mix(vec3(1.0), ${FUR_ROOT}, vUnderFur);\n` : '') +
          (face
            ? FACE_SAMPLE +
              'diffuseColor.rgb = mix(diffuseColor.rgb, faceColor.rgb, faceColor.a);\n' +
              'if (faceColor.a > 0.35 && dot(faceColor.rgb, vec3(0.333)) < 0.28) glossVal = max(glossVal, 0.72);'
            : ''),
      )
      .replace('#include <normal_fragment_maps>', fabric ? FABRIC_BUMP : '#include <normal_fragment_maps>')
      .replace('#include <lights_fragment_begin>', SUN_AFTER_LIGHTS)
      .replace('#include <opaque_fragment>', rimOf(figure) + (fabric ? CLOTH_NAP : '') + '#include <opaque_fragment>')
  }
  mat.customProgramCacheKey = () => `character:${face ? 'face' : 'plain'}:${fabric ? 'fabric' : ''}:${pattern ? 'pattern' : ''}${figure ? ':figure' : ''}`
  return stylize(uniforms, mat)
}

/**
 * A highlight along the strands (Kajiya–Kay): bright where the half vector stands across a strand.
 * A strand runs out from the surface, bending down the surface as it droops, so drooping hair gets
 * a band of light across the head and a fluffy sweater a soft glow at the tips.
 */
const FUR_SHEEN = `
  {
    vec3 strand = normalize(vFurDirection + vec3(1e-5));
    vec3 hv = normalize(sunDir + normalize(vViewPosition));
    // shifted a little toward the root, like a real hair's cuticle
    float th = dot(strand, hv) + 0.1 * (furHash - 0.5) - 0.08;
    float s = pow(max(0.0, 1.0 - th * th), 24.0) * smoothstep(-0.2, 0.3, dot(normal, sunDir));
    outgoingLight += mix(diffuseColor.rgb, vec3(1.0), 0.5) * sunCol * (s * uSheen * vShell);
  }
`

/**
 * Fur shells over a character part (drawn as instances: instance i = shell i + 1). The geometry
 * needs a `fur` attribute (0…1 per vertex: how much fur grows there).
 */
export function createFurMaterial(uniforms: SceneUniforms, look: FurLook, face?: FaceUniforms): MeshLambertMaterial {
  // writes the stencil like the body does: fur covering the body must not count as "the body is
  // hidden", or see-through silhouettes would shine between the strands
  const mat = new MeshLambertMaterial({
    userData: { shared: true },
    vertexColors: true,
    stencilWrite: true,
    stencilRef: 1,
    stencilFunc: AlwaysStencilFunc,
    stencilZPass: ReplaceStencilOp,
  })
  const own = {
    uFurLength: { value: look.length },
    uFurDensity: { value: look.density },
    uFurDroop: { value: look.droop },
    uFurThick: { value: look.thickness },
  }
  mat.onBeforeCompile = (shader) => {
    // The instance colour slot carries shell geometry data. Keep the model's palette.
    shader.vertexShader = shader.vertexShader.replace(
      '#include <color_vertex>',
      `
      #include <color_vertex>
      #ifdef USE_INSTANCING_COLOR
        vColor.rgb = color.rgb;
      #endif
    `,
    )
    Object.assign(shader.uniforms, uniforms.fur, uniforms.plush, own)
    if (face) Object.assign(shader.uniforms, face)
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float fur;
        uniform float uFurShells;
        uniform float uFurFade;
        uniform float uFurLength;
        uniform float uFurDroop;
        varying float vShellCoverage;
        varying float vShell;
        varying float vFur;
        varying vec3 vFurPos;
        varying vec3 vFurDirection;
        varying vec3 vObjPos;
        varying vec3 vObjNormal;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        {
          float shell = (float(gl_InstanceID) + 1.0) / max(uFurShells, 1.0);
          vShellCoverage = 1.0;
          #ifdef USE_INSTANCING_COLOR
            vShellCoverage = instanceColor.r;
            shell = instanceColor.g;
          #endif
          vShell = shell;
          vFur = fur;
          vFurPos = position;
          vObjPos = position;
          vObjNormal = normal;
          float len = uFurLength * fur * uFurFade;
          // "down" in the part's own space: tips hang under gravity whatever the pose
          vec3 down = normalize(transpose(mat3(modelMatrix)) * vec3(0.0, -1.0, 0.0));
          float ph = uTime * (1.7 + uWind * 0.55) + position.x * 0.9 + position.z * 0.7;
          vec3 windDir = normalize(transpose(mat3(modelMatrix)) * vec3(${WIND_DIR[0].toFixed(4)},0.0,${WIND_DIR[1].toFixed(4)}));
          // (the island's gust presses it downwind as it passes, see wind.ts)
          float furGust = windGust(modelMatrix[3].xz, ${WIND_DELAY.fur.toFixed(2)});
          vec3 sway = vec3(sin(ph), 0.0, cos(ph * 0.8)) * (0.045 + 0.065 * uWind) + windDir * (uWind * (0.05 * sin(uTime * 1.4 + position.y * 0.6) + uGust.w * 0.28 * furGust));
          vec3 bend = down * uFurDroop + sway;
          transformed += (normal + bend * shell) * shell * len;
          // The tangent is the derivative of that bent strand at this shell.
          vFurDirection = mat3(viewMatrix * modelMatrix) * (normal + 2.0 * shell * bend);
        }`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        ${PLUSH_DECLS}
        uniform float uFurDensity;
        uniform float uFurThick;
        varying float vShellCoverage;
        varying float vShell;
        varying float vFur;
        varying vec3 vFurPos;
        varying vec3 vFurDirection;
        ${face ? FACE_DECLS : 'varying vec3 vObjPos;\nvarying vec3 vObjNormal;'}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float glossVal = 0.0;
        float furHash = 0.5;
        float fiberPixel = max(length(dFdx(vFurPos)),length(dFdy(vFurPos))) * uFurDensity;
        float fiberDetail = 1.0 - smoothstep(0.30,1.05,fiberPixel);
        {
          // (how long the hairs are is in the shells' distance already: cut off by it too, short fur kept only its
          // roots, scattered over the skin as dark dots)
          float grown = smoothstep(${FUR_EDGE}, vFur);
          if (vShell > grown) discard;
          // organic curl-tuft clumping: softly pull strands toward plush curl centers so hair/wool reads as soft tufts, not static noise
          vec3 curl = sin(vFurPos.yzx * 2.35) * cos(vFurPos.zxy * 1.9);
          vec3 q = (vFurPos + curl * (0.11 * vShell)) * uFurDensity;
          vec3 cell = floor(q);
          vec3 h = fract(sin(vec3(dot(cell, vec3(127.1, 311.7, 74.7)), dot(cell, vec3(269.5, 183.3, 246.1)), dot(cell, vec3(113.5, 271.9, 124.6)))) * 43758.5453);
          float d = length(fract(q) - (0.24 + 0.52 * h));
          float taper = pow(max(0.0, 1.0 - vShell / max(grown, 0.001)), 0.72);
          float r = uFurThick * (0.18 + 0.92 * taper) * (0.78 + 0.44 * h.x);
          // Scale area with coverage. The tuft pattern stays anchored to the model.
          r *= sqrt(vShellCoverage);
          if (d > r) discard;
          ${face ? FACE_SAMPLE + 'if (faceColor.a > 0.25) discard;' : ''}
          // deeper at the roots, sunlit at the tips, gentle tuft variation
          float tuft = 0.93 + 0.07 * sin(dot(vFurPos, vec3(1.9, 2.3, 1.7)));
          diffuseColor.rgb *= mix(${FUR_ROOT}, ${FUR_TIP}, vShell) * mix(1.0,(0.93 + 0.14 * h.y) * tuft,fiberDetail);
          furHash = mix(0.5,h.z,fiberDetail);
        }`,
      )
      .replace('#include <lights_fragment_begin>', SUN_AFTER_LIGHTS)
      .replace('#include <opaque_fragment>', rimOf(true) + FUR_SHEEN + '#include <opaque_fragment>')
  }
  mat.customProgramCacheKey = () => `fur:${face ? 'face' : 'plain'}`
  return stylize(uniforms, mat)
}
