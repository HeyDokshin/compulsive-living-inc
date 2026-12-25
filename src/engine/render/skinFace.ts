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
  /** The mouth, 0 shut … 1 wide open. */
  talk: number
}

export const restingEyes = (): EyePose => ({ shut: 0, smile: 0, wink: 0, slope: 0, wide: 0, lookX: 0, lookY: 0, talk: 0 })

type Skinned = NonNullable<ModelDef['skinned']>

const color = (hex: string) => new Color().setStyle(hex, SRGBColorSpace)

export function createSkinFace(def: Skinned) {
  const { eyes, mouth } = def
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
    uEyeSpark: { value: new Vector2(eyes?.spark ?? 1, 0) },
  }
  return {
    uniforms,
    pose(p: EyePose): void {
      uniforms.uEyeLids.value.set(p.shut, p.smile, p.wink, p.slope)
      uniforms.uEyeLook.value.set(p.lookX, p.lookY, p.wide, 0)
      uniforms.uMouth.value.w = mouth ? p.talk : 0
    },
  }
}
export type SkinFace = ReturnType<typeof createSkinFace>

export const FACE_GLSL = /* glsl */ `
uniform vec4 uEyeR, uEyeL, uEyeLids, uEyeLook, uMouth;
uniform vec3 uEyeColor, uEyeLid;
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
  float a = mix(1.3, mix(-0.42, 0.42, smile), shut) - uEyeLids.w * side * q.x * 0.5 * (1.0 - shut);
  float b = mix(-1.15, mix(0.34, -0.85, smile), shut);
  float line = a + b * q.x * q.x;
  float near = 1.0 - smoothstep(1.16, 1.36, uEyeDrawn > 0.5 ? r / max(wide, 1.0) : r);
  float some = smoothstep(0.0, 0.05, shut + abs(uEyeLids.w));
  float lid = smoothstep(line - aa, line + aa, q.y) * near * some;
  // (smiling, or all the way down: nothing of the eye under the line either)
  lid = max(lid, near * smoothstep(0.72, 0.98, shut));
  skin = mix(skin, uEyeLid * (0.93 + 0.07 * smoothstep(0.0, 0.5, abs(q.y - line))), lid);
  float thick = mix(0.10, 0.17, shut) * sqrt(max(0.0, 1.0 - pow(abs(q.x) / 1.12, 4.0)));
  float lash = (1.0 - smoothstep(thick - aa, thick + aa, abs(q.y - line))) * step(abs(q.x), 1.12) * smoothstep(0.06, 0.3, shut + abs(uEyeLids.w) * 0.5);
  skin = mix(skin, uEyeColor * 0.75, lash);
  seen *= (1.0 - lid) * (1.0 - lash);
  shine = max(shine, seen);
  spark = max(spark, light * (1.0 - lid) * (1.0 - lash));
  smooth_ = max(smooth_, max(near * max(some, uEyeDrawn), seen));
}
/** The mouth as it talks: opens under its painted line, a tongue in it. */
void skinMouth(vec2 at, inout vec3 skin, inout float smooth_) {
  float open = uMouth.w;
  if (open < 0.03) return;
  vec2 q = (at - uMouth.xy) / (uMouth.z * vec2(0.62 + 0.16 * open, 0.12 + 0.78 * open));
  float aa = clamp(fwidth(q.x) + fwidth(q.y), 0.01, 0.6) * 0.75;
  // round below, nearly straight above
  float r = q.y > 0.0 ? length(vec2(q.x, q.y * 2.6)) : length(q);
  float in_ = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, r);
  vec3 inside = mix(vec3(0.16, 0.025, 0.028), vec3(0.62, 0.13, 0.13), smoothstep(1.0 + aa, 1.0 - aa, length((q - vec2(0.0, -0.95)) / vec2(0.78, 0.62))));
  skin = mix(skin, inside, in_ * smoothstep(0.03, 0.12, open));
  smooth_ = max(smooth_, in_);
}
`
