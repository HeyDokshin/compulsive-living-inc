import { MeshLambertMaterial, SRGBColorSpace, Vector2, type MeshStandardMaterial } from 'three'
import type { SceneUniforms } from './SceneUniforms'
import { SHEEN_GLSL } from './sheen'
import { skinDetail } from './skinDetail'
import { FACE_GLSL, type SkinFace } from './skinFace'
import { stylize } from './style'

/** How many detail tiles lie along one of the file's units (a character is about 1.9 of them tall). */
const TILES = 5
/**
 * The surface of a skinned character. Its file brings the picture and the relief; what it is made of comes with the
 * vertices (`kindA`: skin, fur, hair, wool; `kindB`: cloth, leather, metal, gloss — see `models/skinKinds.ts`), and
 * each answers the light in its own way:
 * - skin lets it a little way in: the terminator is wide and warm, never grey;
 * - fur and wool are soft at the edges, hair has a band of light across its strands;
 * - leather, metal, eyes and noses have highlights, cloth has none.
 */
const DECLS = /* glsl */ `
uniform float uRim, uRimBack, uSheen, uBump, uShade, uFill, uMatFade;
uniform sampler2D uSkinDetail;
varying vec4 vKindA, vKindB;
varying vec3 vBindAt, vBindN, vDown;
${SHEEN_GLSL}
${FACE_GLSL}
`

const SURFACE = /* glsl */ `
  float eyeShine = 0.0, eyeSpark = 0.0, laidFlat = 0.0;
  // (between two materials a vertex is half of each)
  vec4 kindA = vKindA, kindB = vKindB;
  float grainH = 0.5;
  if (uMatFade > 0.01) {
    float worn = kindA.y + kindA.z + kindA.w + kindB.x + kindB.y;
    if (worn > 0.05) {
      vec3 p = vBindAt * ${TILES.toFixed(1)};
      vec3 w = pow(abs(normalize(vBindN)), vec3(5.0));
      w /= w.x + w.y + w.z;
      vec4 d = texture2D(uSkinDetail, p.zy) * w.x + texture2D(uSkinDetail, p.xz) * w.y + texture2D(uSkinDetail, p.xy) * w.z;
      grainH = 0.5 + (dot(d, vec4(kindA.w, kindA.y + kindA.z * 1.25, kindB.x * 0.7, kindB.y * 0.8)) - 0.5 * worn) * uMatFade;
      diffuseColor.rgb *= 1.0 + (grainH - 0.5) * mix(0.62, 0.4, clamp(kindA.y + kindA.z, 0.0, 1.0));
    }
  }
  if (vBindAt.z > uEyeFront) {
    skinMouth(vBindAt.xy, diffuseColor.rgb, laidFlat);
    skinEye(vBindAt.xy, uEyeR, -1.0, uEyeLids.x, diffuseColor.rgb, eyeShine, eyeSpark, laidFlat);
    skinEye(vBindAt.xy, uEyeL, 1.0, max(uEyeLids.x, uEyeLids.z), diffuseColor.rgb, eyeShine, eyeSpark, laidFlat);
  }
`

/** The relief of the file (hair's is only noise: less of it), then the material's own grain over it. */
const RELIEF = /* glsl */ `
#ifdef USE_NORMALMAP_TANGENTSPACE
  vec3 formN = normal;
  vec3 mapN = texture2D(normalMap, vNormalMapUv).xyz * 2.0 - 1.0;
  mapN.xy *= normalScale * (1.0 - 0.45 * kindA.z) * (1.0 - laidFlat);
  normal = normalize(tbn * mapN);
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

/** \`directLight\` after the lights' loops is the sun with its shadow in it. */
const SUN = /* glsl */ `#include <lights_fragment_begin>
  vec3 sunDir = vec3(0.0, 1.0, 0.0), sunCol = vec3(0.0), sunFull = vec3(0.0);
  #if NUM_DIR_LIGHTS > 0
    sunDir = directLight.direction;
    sunCol = directLight.color;
    sunFull = directionalLights[0].color;
  #endif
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
    // what the ground, the grass and the air around give back: a figure never sinks into its own shade
    outgoingLight += ambient * uFill * (0.55 + 0.45 * ndv);
    // the light goes a little round the form, and through skin: warm where it comes out
    float into = 0.22 + 0.26 * skin + 0.14 * soft;
    float round_ = max(0.0, (ndl + into) / (1.0 + into)) - max(0.0, ndl);
    vec3 through = mix(vec3(1.0, 0.86, 0.74), vec3(1.0, 0.52, 0.38), skin);
    outgoingLight += diffuseColor.rgb * mix(sunCol, sunFull, 0.35 * skin) * through * (round_ * (0.34 + 0.2 * skin));
    // the far side and one's own shadow: deeper, and warmer for skin (less of the blue and green goes)
    float shade = (1.0 - sheenForm(dot(formN, sunDir), mix(1.0, reached, 0.8), sun, uShade));
    outgoingLight *= 1.0 - shade * mix(mix(vec3(0.6, 0.7, 0.7), vec3(0.3, 0.46, 0.46), fur), vec3(0.05, 0.4, 0.42), skin);
    // the edge: the sky behind, and the sun coming through the fuzz (its own colour, no brighter than it is lit)
    float edge = pow(1.0 - ndv, 3.0);
    float back = pow(clamp(dot(-eye, sunDir), 0.0, 1.0), 1.6) * (0.35 + 0.65 * reached);
    outgoingLight += (ambient * uRim * 1.6 + diffuseColor.rgb * sunFull * (back * uRimBack * 0.5)) * edge * (0.45 + 0.9 * soft);
    outgoingLight += diffuseColor.rgb * sunCol * (sheenFuzz(0.0, ndv, ndl) * 0.8 * soft);
    // hair and fur: a band of light across the strands, broken as strands are
    float strands = hair + fur * 0.4;
    if (strands > 0.02) {
      vec3 down = normalize(vDown - normal * dot(vDown, normal) + vec3(1e-5));
      vec3 hv = normalize(sunDir + eye);
      float shift = (grainH - 0.5) * 0.55;
      float t1 = dot(normalize(down + normal * (0.12 + shift)), hv);
      float t2 = dot(normalize(down + normal * (shift - 0.2)), hv);
      float lit = smoothstep(-0.15, 0.45, ndl) * (0.25 + 0.75 * reached);
      float band = pow(max(0.0, 1.0 - t1 * t1), 60.0) * 0.3 + pow(max(0.0, 1.0 - t2 * t2), 14.0) * 0.22;
      outgoingLight += (diffuseColor.rgb * 1.7 + vec3(0.035, 0.03, 0.026)) * (sunCol * lit + ambient * 0.0) * (band * uSheen * 1.7 * strands);
    }
    // leather, metal, noses and eyes
    float gloss = clamp(kindB.y * 0.42 + kindB.z * 0.86 + kindB.w * 0.7 + skin * 0.07, 0.0, 1.0) * (1.0 - eyeShine) + eyeShine * 0.9;
    float metal = kindB.z * (1.0 - eyeShine);
    if (gloss > 0.03) {
      vec3 hv = normalize(sunDir + eye);
      float ndh = max(0.0, dot(normal, hv));
      vec3 mirror = reflect(-eye, normal);
      float up = dot(mirror, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
      // (no room to mirror here: the sky above, the ground below)
      vec3 around = irradiance * RECIPROCAL_PI * mix(0.35, 1.25, smoothstep(-0.35, 0.5, up));
      vec3 tint = mix(vec3(1.0), diffuseColor.rgb * 1.6, metal);
      outgoingLight = mix(outgoingLight, outgoingLight * 0.55, metal);
      outgoingLight += tint * sunCol * sheenHighlight(gloss, ndh, ndl) * mix(0.55, 1.0, metal);
      outgoingLight += tint * around * (metal * 0.75 + gloss * pow(1.0 - ndv, 4.0) * 0.5);
    }
    // the light in the eyes: of the sky, so they are alive in shade and calm at night
    outgoingLight = mix(outgoingLight, (irradiance * RECIPROCAL_PI + sunCol * 0.3) * 1.25 + vec3(0.02), eyeSpark * 0.94);
  }
`

/** The file's own material (a picture, a relief) as the game's surface of a character. */
export function skinSurface(uniforms: SceneUniforms, src: MeshStandardMaterial, face: SkinFace): MeshLambertMaterial {
  if (src.map) src.map.colorSpace = SRGBColorSpace
  // (the loader turns the relief's y over for files without tangents: without it every slope in it faced the wrong way)
  const normalScale = src.normalScale?.clone() ?? new Vector2(1, 1)
  const material = new MeshLambertMaterial({ map: src.map, normalMap: src.normalMap, normalScale, color: src.color, userData: { shared: true } })
  src.dispose()
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms.plush, uniforms.fabric, face.uniforms, { uSkinDetail: { value: skinDetail() } })
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 kindA, kindB;\nvarying vec4 vKindA, vKindB;\nvarying vec3 vBindAt, vBindN, vDown;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvKindA = kindA; vKindB = kindB; vBindAt = position; vBindN = normal;')
      .replace(
        '#include <skinnormal_vertex>',
        `#include <skinnormal_vertex>
        #ifdef USE_SKINNING
          vDown = normalMatrix * (skinMatrix * vec4(0.0, -1.0, 0.0, 0.0)).xyz;
        #else
          vDown = normalMatrix * vec3(0.0, -1.0, 0.0);
        #endif`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + DECLS)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + SURFACE)
      .replace('#include <normal_fragment_maps>', RELIEF)
      .replace('#include <lights_fragment_begin>', SUN)
      .replace('#include <opaque_fragment>', LIGHT + '#include <opaque_fragment>')
  }
  material.customProgramCacheKey = () => 'skin-surface'
  return stylize(uniforms, material)
}
