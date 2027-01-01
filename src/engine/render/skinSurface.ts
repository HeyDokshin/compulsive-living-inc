import {
  AlwaysStencilFunc,
  BackSide,
  DoubleSide,
  FrontSide,
  ReplaceStencilOp,
  MeshLambertMaterial,
  SRGBColorSpace,
  Vector2,
  type MeshStandardMaterial,
} from 'three'
import type { FurLayers } from '../models/skinFur'
import type { SceneUniforms } from './SceneUniforms'
import { SHEEN_GLSL } from './sheen'
import { skinDetail } from './skinDetail'
import { FACE_GLSL, LIFT_GLSL, type SkinFace } from './skinFace'
import { SKIN_LAMPS, SKIN_LIGHT_GLSL } from './skinLight'
import { stylize } from './style'
import { WIND_DELAY, WIND_DIR } from './wind'
import { WET_GLOSS, WORN_COVER, WORN_GLSL } from './wornShader'

/** How many detail tiles lie along one of the file's units (a character is about 1.9 of them tall). */
const TILES = 5
/**
 * The surface of a skinned character. Its file brings the picture and the relief; what it is made of comes with the
 * vertices (`kindA`: skin, fur, hair, wool; `kindB`: cloth, leather, metal, gloss — see `models/skinKinds.ts`), and
 * each answers the light in its own way:
 * - ears let the sun behind them through (`thin`, same file);
 * - skin lets it a little way in: the terminator is wide and warm, never grey;
 * - fur and wool are soft at the edges, hair has a band of light across its strands;
 * - leather, metal, eyes and noses have highlights, cloth has none.
 * Snow lies on it and rain wets it by itself (`wornShader.ts`), not as on the things around (`surfaceWeather.ts`).
 */
const DECLS = /* glsl */ `
uniform float uRim, uRimBack, uSheen, uBump, uShade, uFill, uFillFeet, uFillDark, uRimSun, uRimLamp, uEarGlow, uMatFade;
uniform sampler2D uSkinDetail;
varying vec4 vKindA, vKindB;
varying vec3 vBindAt, vBindN, vDown;
uniform vec4 uNeck;
varying float vBeheaded, vThin;
${SHEEN_GLSL}
${SKIN_LIGHT_GLSL}
${FACE_GLSL}
${WORN_GLSL}
`

const SURFACE = /* glsl */ `
  float eyeShine = 0.0, eyeSpark = 0.0, laidFlat = 0.0;
  // (between two materials a vertex is half of each)
  vec4 kindA = vKindA, kindB = max(vKindB, 0.0);
  float grainH = 0.5;
  if (uMatFade > 0.01) {
    float worn = kindA.y + kindA.z + kindA.w + kindB.x + kindB.y;
    if (worn > 0.05) {
      vec3 p = vBindAt * ${TILES.toFixed(1)};
      vec3 w = pow(abs(normalize(vBindN)), vec3(5.0));
      w /= w.x + w.y + w.z;
      vec4 d = texture2D(uSkinDetail, p.zy) * w.x + texture2D(uSkinDetail, p.xz) * w.y + texture2D(uSkinDetail, p.xy) * w.z;
      grainH = 0.5 + (dot(d, vec4(kindA.w, kindA.y + kindA.z * 1.25, kindB.x * 0.7, kindB.y * 0.6)) - 0.5 * worn) * uMatFade;
      diffuseColor.rgb *= 1.0 + (grainH - 0.5) * mix(0.52, 0.32, clamp(kindA.y + kindA.z * 0.6, 0.0, 1.0));
    }
  }
  // (glasses before the eyes are not the face: a lid does not close over their rim. Below 0: metal of a light character, which only this asks of)
  if (vBindAt.z > uEyeFront && abs(vKindB.z) < 0.5) {
    if (kindA.z < 0.5) skinBrow(vBindAt.xy, diffuseColor.rgb); // (a lock of hair hangs over a brow)
    skinMouth(vBindAt.xy, diffuseColor.rgb, laidFlat);
    skinEye(vBindAt.xy, uEyeR, -1.0, uEyeLids.x, diffuseColor.rgb, eyeShine, eyeSpark, laidFlat);
    skinEye(vBindAt.xy, uEyeL, 1.0, max(uEyeLids.x, uEyeLids.z), diffuseColor.rgb, eyeShine, eyeSpark, laidFlat);
  }
`

/**
 * Seen from its own eyes a figure has no head: it is pressed flat into the collar, a dark lid over what is inside. The chin and
 * the hair come lower than the bone the head turns on: of what is so near under it, skin and hair go with the head, and clothes stay.
 */
const COLLAR = { under: 0.26, wide: 0.42, sunk: 0.2, lid: 0.25 } as const
const NECK = /* glsl */ `#include <skinning_vertex>
  #ifdef USE_SKINNING
    if (uNeck.w > 0.5) {
      float under = uNeck.y - position.y;
      bool loose = bare > 0.5 && under < ${COLLAR.under.toFixed(2)} && abs(position.x - uNeck.x) < ${COLLAR.wide.toFixed(2)};
      if (under < 0.0 || loose) {
        vBeheaded = 1.0;
        vec2 out_ = position.xz - uNeck.xz;
        out_ *= min(0.85, ${COLLAR.lid.toFixed(2)} / max(1e-4, length(out_)));
        transformed = (bindMatrixInverse * getBoneMatrix(uHeadBone) * bindMatrix * vec4(uNeck.x + out_.x, uNeck.y - ${COLLAR.sunk.toFixed(2)}, uNeck.z + out_.y, 1.0)).xyz;
      }
    }
  #endif`
const COLLAR_INSIDE = /* glsl */ `
  if (uNeck.w > 0.5) {
    // (half of what is stretched from the clothes to the lid goes: a lock of hair before the chest was drawn out into a bar)
    if (vBeheaded > 0.001 && vBeheaded < 0.5) discard;
    if (vBeheaded > 0.001) diffuseColor.rgb = vec3(0.012);
    else if (!gl_FrontFacing && uNeck.y - vBindAt.y < 0.6 && abs(vBindAt.x - uNeck.x) < 0.3) diffuseColor.rgb *= 0.1;
  }
`

/** The relief of the file (hair's is only noise: less of it), then the material's own grain over it. */
const RELIEF = /* glsl */ `
// (seen from behind: a fold where an arm hangs down. It is lit as the cloth around it, not as its lining)
normal *= faceDirection;
#ifdef USE_NORMALMAP_TANGENTSPACE
  vec3 formN = normal;
  vec3 mapN = texture2D(normalMap, vNormalMapUv).xyz * 2.0 - 1.0;
  mapN.xy *= normalScale * (1.0 - 0.45 * kindA.z) * (1.0 - laidFlat);
  normal = normalize(tbn * mapN) * faceDirection;
#else
  vec3 formN = normal;
#endif
  {
    vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition);
    float h = (grainH - 0.5) * 0.0065 * uBump;
    vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx);
    float det = dot(dpx, r1);
    vec3 grad = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
    if (abs(det) > 1e-10) normal = normalize(abs(det) * normal - grad);
  }
`

/**
 * \`directLight\` after the lights' loops is the sun with its shadow in it. Of the lamps (a room's here, the island's in
 * \`lampShade.ts\`): all their light at this spot, and what of it falls on the edge (were this one).
 */
const SUN = /* glsl */ `#include <lights_fragment_begin>
  vec3 sunDir = vec3(0.0, 1.0, 0.0), sunCol = vec3(0.0), sunFull = vec3(0.0);
  #if NUM_DIR_LIGHTS > 0
    sunDir = directLight.direction;
    sunCol = directLight.color;
    sunFull = directionalLights[0].color;
  #endif
  ${SKIN_LAMPS}
`

const LIGHT = /* glsl */ `
  {
    const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
    vec3 eye = normalize(vViewPosition);
    float skin = kindA.x, fur = kindA.y, hair = kindA.z, wool = kindA.w;
    float soft = clamp(fur + wool + hair * 0.5 + kindB.x * 0.6, 0.0, 1.0);
    float ndv = clamp(dot(normal, eye), 0.0, 1.0);
    float ndl = dot(normal, sunDir);
    float full = dot(sunFull, LUMA);
    float sun = clamp(full / 1.5, 0.0, 1.0);
    float reached = full > 0.0001 ? clamp(dot(sunCol, LUMA) / full, 0.0, 1.0) : 1.0;
    vec3 ambient = reflectedLight.indirectDiffuse;
    // what the ground, the grass and the air around give back: a figure never sinks into its own shade, its face least of
    // all; and nearly black paws and boots take more of it, or they were holes in the picture
    float fillShare = skinFillAt(vBindAt.y, uFillFeet, uMouth.y) + skinFillDark(dot(diffuseColor.rgb, LUMA), full, uFillDark);
    outgoingLight += ambient * uFill * (0.55 + 0.45 * ndv) * fillShare;
    // the light goes a little round the form, and through skin: warm where it comes out
    float into = 0.22 + 0.26 * skin + 0.14 * soft;
    float round_ = max(0.0, (ndl + into) / (1.0 + into)) - max(0.0, ndl);
    vec3 through = mix(vec3(1.0, 0.86, 0.74), vec3(1.0, 0.52, 0.38), skin);
    outgoingLight += diffuseColor.rgb * mix(sunCol, sunFull, 0.35 * skin) * through * (round_ * (0.34 + 0.2 * skin));
    // the far side and one's own shadow: deeper, and warmer for skin (less of the blue and green goes)
    float shade = (1.0 - sheenForm(dot(formN, sunDir), mix(1.0, reached, 0.8), sun, uShade));
    outgoingLight *= 1.0 - shade * mix(mix(vec3(0.6, 0.7, 0.7), vec3(0.3, 0.46, 0.46), fur), vec3(0.05, 0.4, 0.42), skin);
    // the sun behind an ear comes through it (before the edge: there is less room left for that)
    outgoingLight += diffuseColor.rgb * sunFull * skinEarGlow(vThin, ndl, reached) * uEarGlow * (1.0 - snowed);
    // the edge: the sky behind, the sun through the fuzz and on its side, the lamps (its own colour, hardly brighter than
    // it is where the light falls full on it: a white halo it is not). The inside of a sleeve has no edge in the light
    float outside = gl_FrontFacing ? 1.0 : 0.0;
    vec3 rim = skinEdge(ambient, diffuseColor.rgb * sunCol, diffuseColor.rgb * sunFull, diffuseColor.rgb * lampsEdge * outside, reached, ndv, outside > 0.5 ? ndl : min(ndl, 0.0), clamp(dot(-eye, sunDir), 0.0, 1.0), soft);
    float lit = skinFullLight(dot(diffuseColor.rgb * (sunFull * RECIPROCAL_PI + lampsFull), LUMA), dot(ambient, LUMA), uFill, fillShare);
    outgoingLight += rim * skinEdgeKept(dot(outgoingLight, LUMA), dot(rim, LUMA), lit);
    // hair and fur: a band of light across the strands, broken as strands are
    float strands = hair + fur * 0.4;
    if (strands > 0.02) {
      // (over the shape of the hair, not over every groove in it: by the relief's own slopes the band fell apart into
      // light and dark patches with sharp edges; at the crown, where the strands part, there is none)
      vec3 along = vDown - formN * dot(vDown, formN);
      float runs = length(along);
      vec3 down = along / max(runs, 1e-3);
      vec3 hv = normalize(sunDir + eye);
      float shift = (grainH - 0.5) * 0.22;
      float t1 = dot(normalize(down + formN * (0.12 + shift)), hv);
      float t2 = dot(normalize(down + formN * (shift - 0.2)), hv);
      float lit = smoothstep(-0.35, 0.65, dot(formN, sunDir)) * (0.25 + 0.75 * reached);
      float band = pow(max(0.0, 1.0 - t1 * t1), 30.0) * 0.16 + pow(max(0.0, 1.0 - t2 * t2), 4.0) * 0.12;
      band *= smoothstep(0.1, 0.6, runs) * (0.55 + 0.9 * grainH);
      outgoingLight += (diffuseColor.rgb * 1.7 + vec3(0.035, 0.03, 0.026)) * (sunCol * lit + ambient * 0.0) * (band * uSheen * 1.7 * strands);
    }
    // leather, metal, noses and eyes (the hollow of a mouth in a beak does not shine as the beak does)
    float gloss = clamp(kindB.y * 0.3 + kindB.z * 0.86 + kindB.w * 0.7 + skin * 0.07, 0.0, 1.0) * (1.0 - max(eyeShine, 0.8 * laidFlat)) + eyeShine * 0.6;
    ${WET_GLOSS}
    float metal = kindB.z * (1.0 - eyeShine);
    if (gloss > 0.03) {
      vec3 tint = mix(vec3(1.0), diffuseColor.rgb * 1.6, metal);
      float sheen = mix(0.55, 1.0, metal);
      vec3 hv = normalize(sunDir + eye);
      float ndh = max(0.0, dot(normal, hv));
      vec3 mirror = reflect(-eye, normal);
      float up = dot(mirror, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
      // (no room to mirror here: the sky above, the ground below)
      vec3 around = irradiance * RECIPROCAL_PI * mix(0.35, 1.25, smoothstep(-0.35, 0.5, up));
      outgoingLight = mix(outgoingLight, outgoingLight * 0.55, metal);
      outgoingLight += tint * sunCol * (sheenHighlight(gloss, ndh, ndl) * sheen);
      if (uRimLamp > 0.0 && lampsFull.g > 0.001) {
        // (one highlight for all the lamps, from where most of their light comes: the nearest; between two as bright there is less of it)
        vec3 way = lampsWay + (viewMatrix * vec4(lampsOutdoors, 0.0)).xyz;
        vec3 lampDir = normalize(way + vec3(0.0, 1e-5, 0.0));
        float one = min(1.0, length(way) / lampsFull.g);
        outgoingLight += tint * lampsFull * (PI * uRimLamp * one * sheenHighlight(gloss, max(0.0, dot(normal, normalize(lampDir + eye))), dot(normal, lampDir)) * sheen);
      }
      outgoingLight += tint * around * (metal * 0.75 + gloss * pow(1.0 - ndv, 4.0) * 0.5);
    }
    // the light in the eyes: of the sky, so they are alive in shade and calm at night
    outgoingLight = mix(outgoingLight, (irradiance * RECIPROCAL_PI + sunCol * 0.3) * 1.25 + vec3(0.02), eyeSpark * 0.94);
  }
`

/** Hairs: how long (the file's units), how many along one of them, how much the tips hang down. */
const HAIR = { long: 0.015, dense: 88, hang: 0.55 } as const
/** How far (shares of their length) the tips go with a light breeze: to and fro always, and over in the hardest gust. */
const COMBED = { flutter: 0.06, gust: 0.4 } as const
const f = (n: number) => (Number.isInteger(n) ? n.toFixed(1) : String(n))

/** A layer of fur is the skin moved out along its normals, combed down and by the wind… */
const LAYER_VERTEX = /* glsl */ `
  vLayer = (float(gl_InstanceID) + 1.0) / uLayers;
  // (short about the eyes and the mouth: the lines of the face stay)
  float plain = uEyeFront > 100.0 || position.z < 0.0 ? 1.0 : min(length((position.xy - uMouth.xy) * vec2(0.8, 1.1)), min(length(position.xy - uEyeR.xy), length(position.xy - uEyeL.xy)) + 0.02);
  vec3 combed = vec3(0.0, -${f(HAIR.hang)}, 0.0);
  if (uFurWind > 0.0) {
    // (the wind in the axes of the file: back through the place it stands in and through its bones)
    vec3 blows = vec3(${f(WIND_DIR[0])}, 0.0, ${f(WIND_DIR[1])}) * mat3(modelMatrix);
    #ifdef USE_SKINNING
      blows = blows * mat3(skinMatrix);
    #endif
    float gust = uGust.w * windGust(modelMatrix[3].xz, ${WIND_DELAY.fur.toFixed(2)});
    vec3 over = normalize(blows) * (uWind * uFurWind * (${f(COMBED.gust)} * gust + ${f(COMBED.flutter)} * sin(uTime * 5.0 + dot(position, vec3(9.0, 7.0, 8.0)))));
    // (along the skin: hairs are neither pressed into it nor drawn out)
    combed += over - normal * dot(over, normal);
  }
  transformed += (normal + combed * vLayer) * (vLayer * ${f(HAIR.long)} * uGrown * kindA.y * mix(0.22, 1.0, smoothstep(0.05, 0.19, plain)));
`
/** …of which only the hairs' cross-sections are left; none over the eyes and the mouth. */
const LAYER_FRAGMENT = /* glsl */ `
  {
    if (vLayer > vKindA.y + 0.001) discard;
    if (vBindAt.z > uEyeFront) {
      if (length((vBindAt.xy - uEyeR.xy) / uEyeR.zw) < 1.3 || length((vBindAt.xy - uEyeL.xy) / uEyeL.zw) < 1.3) discard;
      if ((uMouth.w > 0.03 || uMouthShape.z > 0.5) && length((vBindAt.xy - uMouth.xy) / uMouth.z) < 1.0) discard;
    }
    // hairs lean together in tufts
    vec3 tuft = sin(vBindAt.yzx * 41.0) * cos(vBindAt.zxy * 33.0);
    vec3 at = vBindAt + tuft * (0.006 * vLayer);
    at.y += vLayer * 0.004;
    vec3 q = at * ${f(HAIR.dense)};
    vec3 cell = floor(q);
    vec3 h = fract(sin(vec3(dot(cell, vec3(127.1, 311.7, 74.7)), dot(cell, vec3(269.5, 183.3, 246.1)), dot(cell, vec3(113.5, 271.9, 124.6)))) * 43758.5453);
    float thick = 0.62 * pow(1.0 - vLayer * (0.62 + 0.38 * h.z), 0.6);
    if (vLayer * (0.62 + 0.38 * h.z) > 0.97 || length(fract(q) - (0.28 + 0.44 * h)) > thick) discard;
    diffuseColor.rgb *= mix(0.9, 1.1, vLayer) * (0.93 + 0.14 * h.x);
  }
`

/**
 * The file's own material (a picture, a relief) as the game's surface of a character. With `fur`, one layer of its
 * fur (\`models/skinFur.ts\`): the same light on the same picture.
 */
export function skinSurface(uniforms: SceneUniforms, src: MeshStandardMaterial, face: SkinFace, fur?: FurLayers): MeshLambertMaterial {
  if (src.map) src.map.colorSpace = SRGBColorSpace
  // (the loader turns the relief's y over for files without tangents: without it every slope in it faced the wrong way)
  const normalScale = src.normalScale?.clone() ?? new Vector2(1, 1)
  const material = new MeshLambertMaterial({
    map: src.map,
    normalMap: src.normalMap,
    normalScale,
    color: src.color,
    // a sleeve folds over itself at the shoulder: one-sided, one looked through a slit there. (Its shadow as before)
    side: DoubleSide,
    shadowSide: BackSide,
    userData: { shared: true },
  })
  // the fur writes the stencil like the body does: a body under its fur is not a hidden one (see the silhouettes)
  if (fur) Object.assign(material, { side: FrontSide, stencilWrite: true, stencilRef: 1, stencilFunc: AlwaysStencilFunc, stencilZPass: ReplaceStencilOp })
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms.plush, uniforms.fabric, face.uniforms, { uSkinDetail: { value: skinDetail() } }, fur)
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec4 kindA, kindB;\nattribute float bare, thin;\nvarying vec4 vKindA, vKindB;\nvarying vec3 vBindAt, vBindN, vDown;\nuniform vec4 uNeck;\nuniform float uHeadBone;\nvarying float vBeheaded, vThin;\n' +
          LIFT_GLSL,
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvKindA = kindA; vKindB = kindB; if (bare < 0.0) vKindB.z = -1.0; vBindAt = position; vBindN = normal; vBeheaded = 0.0; vThin = thin;\ntransformed.y += faceLift(position);',
      )
      .replace('#include <skinning_vertex>', NECK)
      .replace(
        '#include <skinnormal_vertex>',
        `#include <skinnormal_vertex>
        #ifdef USE_SKINNING
          vDown = normalMatrix * (skinMatrix * vec4(0.0, -1.0, 0.0, 0.0)).xyz;
        #else
          vDown = normalMatrix * vec3(0.0, -1.0, 0.0);
        #endif`,
      )
    if (fur) shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + LAYER_VERTEX)
    if (fur)
      shader.vertexShader = shader.vertexShader.replace(
        '#include <common>',
        '#include <common>\nuniform float uLayers, uGrown, uFurWind;\nvarying float vLayer;',
      )
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + (fur ? 'varying float vLayer;\n' : '') + DECLS)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + (fur ? LAYER_FRAGMENT : '') + SURFACE + COLLAR_INSIDE)
      .replace('#include <normal_fragment_maps>', RELIEF + WORN_COVER)
      .replace('#include <lights_fragment_begin>', SUN)
      .replace('#include <opaque_fragment>', LIGHT + '#include <opaque_fragment>')
  }
  material.customProgramCacheKey = () => (fur ? 'skin-fur' : 'skin-surface')
  return stylize(uniforms, material, { lamps: 'skin' })
}
