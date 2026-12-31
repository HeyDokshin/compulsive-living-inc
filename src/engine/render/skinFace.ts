import { Color, SRGBColorSpace, Vector2, Vector4 } from 'three'
import type { ModelDef } from '../models/defs'

/**
 * The living part of a skinned character's face, drawn by its material where its eyes and mouth are (`skinned.eyes`,
 * `skinned.mouth`, in the file's own units on the front of the head): sharp at any zoom, no picture to repaint.
 */

/** What a face does now; whoever plays it (the `faces` plugin) writes it, the material reads it every frame. */
export interface EyePose {
  /** How shut the eyes are, 0 open … 1 shut: the lid comes down… */
  shut: number
  /** …or (1) the eye closes into a smiling arc. */
  smile: number
  /** The same for the eye on the character's own left, on top of `shut` (a wink). */
  wink: number
  /** The lids' slope: + the inner end down (cross), − the outer end down (sad). */
  slope: number
  /** Eyes this much wider than at rest (surprised). */
  wide: number
  /** Where they look, −1…1: to the character's own left, up. */
  lookX: number
  lookY: number
  /** The brows, −1 down … 1 up. */
  brow: number
  /** The mouth, 0 shut … 1 wide open… */
  talk: number
  /** …its lips drawn together into a ring (1: an "o")… */
  round: number
  /** …and its corners: −1 down (sad) … 1 up (a broad smile). */
  curve: number
}

export const restingEyes = (): EyePose => ({
  shut: 0,
  smile: 0,
  wink: 0,
  slope: 0,
  wide: 0,
  lookX: 0,
  lookY: 0,
  brow: 0,
  talk: 0,
  round: 0,
  curve: 0,
})

/** Brows are painted about so far over the middle of an eye; so much round them moves, and so far (the file's units). */
const BROW = { over: 0.095, wide: 0.12, high: 0.052, lift: 0.02 } as const

type Skinned = NonNullable<ModelDef['skinned']>

const color = (hex: string) => new Color().setStyle(hex, SRGBColorSpace)

export function createSkinFace(def: Skinned) {
  const { eyes, mouth } = def
  const lip = color(mouth?.lip ?? '#000000')
  const uniforms = {
    /** Middle and half sizes of the eye on the character's right (−x) and left. */
    uEyeR: { value: new Vector4(...(eyes ? [eyes.right[0], eyes.right[1], ...eyes.size] : [0, 0, 1, 1])) },
    uEyeL: { value: new Vector4(...(eyes ? [eyes.left[0], eyes.left[1], ...eyes.size] : [0, 0, 1, 1])) },
    uEyeFront: { value: eyes?.front ?? 1e3 },
    uEyeColor: { value: color(eyes?.color ?? '#2b1d17') },
    uEyeLid: { value: color(eyes?.lid ?? '#f0c0a0') },
    /** 1: the eyes themselves are drawn (the file has none), 0: only lids and light over the file's. */
    uEyeDrawn: { value: eyes?.drawn ? 1 : 0 },
    /** x: shut, y: smiling, z: the left one's wink, w: slope. */
    uEyeLids: { value: new Vector4() },
    /** x, y: where they look, z: wider. */
    uEyeLook: { value: new Vector4() },
    /** Middle of the mouth's line, half its width; w: how open. */
    uMouth: { value: new Vector4(mouth?.at[0] ?? 0, mouth?.at[1] ?? 0, mouth?.wide ?? 1, 0) },
    /** How far its corners are up, how round it is; z: 1, the closed one is drawn too (the file has none); w: like a cat's. */
    uMouthShape: { value: new Vector4(0, 0, mouth?.drawn ? 1 : 0, mouth?.cat ?? 0) },
    uMouthLine: { value: color(mouth?.color ?? '#5c3028') },
    /** The lips round it; w: how much of them there is. */
    uMouthLip: { value: new Vector4(lip.r, lip.g, lip.b, mouth?.lip ? 1 : 0) },
    /** How far the brows are up, and how much their inner ends are down. */
    uBrow: { value: new Vector2() },
    uEyeSpark: { value: new Vector2(eyes?.spark ?? 1, 0) },
    /** The top of the neck (the bind pose), w: 1, the head over it is not drawn; and the bone the head turns on. */
    uNeck: { value: new Vector4(0, 1e3, 0, 0) },
    uHeadBone: { value: 0 },
    /** Snow and water on the whole of it, 0…1 (`wornWeather.ts`): none but on whom the EntityRenderer draws. */
    uWorn: { value: new Vector2() },
  }
  return {
    uniforms,
    pose(p: EyePose): void {
      uniforms.uEyeLids.value.set(p.shut, p.smile, p.wink, p.slope)
      uniforms.uEyeLook.value.set(p.lookX, p.lookY, p.wide, 0)
      uniforms.uBrow.value.set(p.brow, p.slope)
      uniforms.uMouth.value.w = mouth ? p.talk : 0
      uniforms.uMouthShape.value.x = p.curve
      uniforms.uMouthShape.value.y = p.round
    },
  }
}
export type SkinFace = ReturnType<typeof createSkinFace>

export const FACE_GLSL = /* glsl */ `
uniform vec4 uEyeR, uEyeL, uEyeLids, uEyeLook, uMouth, uMouthShape, uMouthLip;
uniform vec3 uEyeColor, uEyeLid, uMouthLine;
uniform vec2 uEyeSpark;
uniform float uEyeFront, uEyeDrawn;
/** One eye over the skin: shine = how much of it is wet, spark = the light in it. */
void skinEye(vec2 at, vec4 eye, float side, float shut, inout vec3 skin, inout float shine, inout float spark, inout float smooth_) {
  vec2 q = (at - eye.xy) / eye.zw;
  float r = length(q);
  if (r > 2.0) return;
  float aa = clamp(fwidth(q.x) + fwidth(q.y), 0.01, 0.6) * 0.75;
  float wide = 1.0 + uEyeLook.z;
  vec2 g = (q - uEyeLook.xy * vec2(0.34, 0.26)) / wide;
  float rg = length(g);
  float ball = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, uEyeDrawn > 0.5 ? rg : r);
  float seen = ball;
  if (uEyeDrawn > 0.5) {
    // a bead: deep in the middle, a warm crescent of light through its foot
    vec3 bead = uEyeColor * mix(1.0, 0.42, 1.0 - smoothstep(0.3, 0.75, length(g - vec2(0.0, 0.1))));
    bead += (uEyeColor * 1.5 + vec3(0.09, 0.035, 0.012)) * smoothstep(0.35, 0.95, rg) * smoothstep(0.1, -0.85, g.y);
    skin = mix(skin, bead, ball);
  }
  // the light in the eye keeps its place as the eye turns, but for a little
  vec2 c = (q - uEyeLook.xy * vec2(0.16, 0.12)) / wide;
  float main_ = 1.0 - smoothstep(0.24 - aa, 0.24 + aa, length((c - vec2(-0.3, 0.38)) * vec2(1.0, 0.9)));
  float small = 1.0 - smoothstep(0.12 - aa, 0.12 + aa, length(c - vec2(0.33, -0.36)));
  float light = max(main_, small * 0.55) * uEyeSpark.x * ball;
  // the lid: from above the eye down to its foot, or both together into a smiling arc
  float smile = uEyeLids.y;
  float a = mix(1.3, mix(-0.42, 0.42, smile), shut) + uEyeLids.w * side * q.x * 0.5 * (1.0 - shut);
  float b = mix(-1.15, mix(0.34, -0.85, smile), shut);
  float line = a + b * q.x * q.x;
  float near = 1.0 - smoothstep(1.16, 1.36, uEyeDrawn > 0.5 ? r / max(wide, 1.0) : r);
  float some = smoothstep(0.0, 0.05, shut + abs(uEyeLids.w));
  float lid = smoothstep(line - aa, line + aa, q.y) * near * some;
  // (smiling, or all the way down: nothing of the eye under the line either)
  lid = max(lid, near * smoothstep(0.72, 0.98, shut));
  skin = mix(skin, uEyeLid * (0.93 + 0.07 * smoothstep(0.0, 0.5, abs(q.y - line))), lid);
  float thick = mix(0.10, 0.23, shut) * sqrt(max(0.0, 1.0 - pow(abs(q.x) / 1.12, 4.0)));
  float lash = (1.0 - smoothstep(thick - aa, thick + aa, abs(q.y - line))) * step(abs(q.x), 1.12) * smoothstep(0.06, 0.3, shut + abs(uEyeLids.w) * 0.5);
  skin = mix(skin, uEyeColor * 0.75, lash);
  seen *= (1.0 - lid) * (1.0 - lash);
  shine = max(shine, seen);
  spark = max(spark, light * (1.0 - lid) * (1.0 - lash));
  smooth_ = max(smooth_, max(near * max(some, uEyeDrawn), seen));
}
/** How far inside a mouth so wide, open so far up and down about its line, a point is: every edge of it \`grow\` further out. */
float mouthDepth(vec2 q, float wide, float up, float down, float curve, float cat, float grow) {
  float x = q.x / (wide + grow);
  float s = sqrt(max(0.0, 1.0 - x * x));
  float two = 2.0 * abs(x) - 1.0;
  float line = curve * 0.36 * (x * x - 0.4) * wide + cat * 0.2 * (two * two - 0.4);
  float d = min(line + s * (up + grow) - q.y, q.y - line + s * (down + grow));
  return abs(x) > 1.0 ? -1.0 : d;
}
/** The mouth: opens under its painted line, or is drawn whole; a tongue in it. */
void skinMouth(vec2 at, inout vec3 skin, inout float smooth_) {
  float open = uMouth.w, drawn = uMouthShape.z;
  if (open < 0.03 && drawn < 0.5) return;
  vec2 q = (at - uMouth.xy) / uMouth.z;
  if (max(abs(q.x), abs(q.y)) > 1.7) return;
  float aa = clamp(fwidth(q.x) + fwidth(q.y), 0.01, 0.6) * 0.6;
  float parted = smoothstep(0.02, 0.22, open), ring = uMouthShape.y * parted;
  float wide = mix(mix(0.64, 0.96, drawn), 0.8, parted) * (1.0 - 0.4 * ring);
  float down = (0.08 * parted + 0.82 * open) * (1.0 - 0.12 * ring), up = down * mix(0.34, 0.8, ring);
  float curve = uMouthShape.x * drawn * (1.0 - 0.7 * ring), cat = uMouthShape.w * drawn * (1.0 - parted);
  float lips = smoothstep(-aa, aa, mouthDepth(q, wide, up, down, curve, cat, 0.22)) * uMouthLip.w;
  skin = mix(skin, uMouthLip.rgb, lips);
  float edge = smoothstep(-aa, aa, mouthDepth(q, wide, up, down, curve, cat, 0.1)) * drawn;
  skin = mix(skin, uMouthLine, edge);
  float in_ = smoothstep(-aa, aa, mouthDepth(q, wide, up, down, curve, cat, 0.0)) * parted;
  vec3 inside = mix(vec3(0.16, 0.025, 0.028), vec3(0.62, 0.13, 0.13), smoothstep(1.0 + aa, 1.0 - aa, length((q - vec2(0.0, -down)) / vec2(wide * 0.72, max(down, 0.05) * 0.62))));
  skin = mix(skin, inside, in_);
  smooth_ = max(smooth_, max(in_, max(edge, lips)));
}
`

/** How far up the skin goes at a point of the front: the painted brows with it. */
export const BROW_GLSL = /* glsl */ `
uniform vec4 uEyeR, uEyeL;
uniform vec2 uBrow;
uniform float uEyeFront;
float browLift(vec3 at) {
  if (at.z < uEyeFront) return 0.0;
  float side = at.x > 0.0 ? 1.0 : -1.0;
  vec2 q = (at.xy - (side > 0.0 ? uEyeL.xy : uEyeR.xy) - vec2(0.0, ${BROW.over})) / vec2(${BROW.wide}, ${BROW.high});
  float near = max(0.0, 1.0 - dot(q, q));
  return near * near * ${BROW.lift} * (uBrow.x + uBrow.y * side * q.x * 1.6);
}
`
