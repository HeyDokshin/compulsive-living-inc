/**
 * How a thing answers the light, by the `gloss` of its part (a model's palette character → 0…1):
 * - cloth (about 0): no highlight at all, a wide soft nap towards its edges where the sun reaches;
 * - wood, leather (the middle): a soft, wide, weak highlight;
 * - glaze, glass, polished metal (0.8 and up): a bright highlight with a clean edge on top of it.
 * Unmarked parts (0.08…0.12) are neither cloth nor glaze: they look as they always did.
 * The same numbers on the CPU (tested) and in the shader (`SHEEN_GLSL`).
 */
const CLOTH_UP_TO = [0.02, 0.07] as const
const GLAZE_FROM = [0.78, 0.9] as const
/** The clean highlight: n·h from where it starts to where it is full, and how bright. */
const CRISP = [0.984, 0.99] as const
const CRISP_BRIGHT = 0.95
/** The nap: how wide (a power of 1 − n·v), how bright. */
const NAP_POWER = 1.6
const NAP_BRIGHT = 0.2

const clamp01 = (x: number) => Math.min(1, Math.max(0, x))
const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}

/** How much of a part is cloth (1 at gloss 0 … 0 from 0.07). */
export const clothShare = (gloss: number) => 1 - smoothstep(CLOTH_UP_TO[0], CLOTH_UP_TO[1], gloss)
/** How much of a part is glaze (0 up to 0.78 … 1 from 0.9). */
export const glazeShare = (gloss: number) => smoothstep(GLAZE_FROM[0], GLAZE_FROM[1], gloss)

/** The sun's highlight (× its colour): `ndh` = normal · half vector, `ndl` = normal · sun. */
export function highlight(gloss: number, ndh: number, ndl: number): number {
  if (gloss <= 0.02) return 0
  const lit = smoothstep(-0.05, 0.2, ndl)
  const soft = Math.pow(Math.max(0, ndh), 18 + 78 * gloss * gloss) * gloss * (0.25 + 0.85 * gloss)
  const crisp = smoothstep(CRISP[0], CRISP[1], ndh) * CRISP_BRIGHT
  return lit * (soft + (Math.max(soft, crisp) - soft) * glazeShare(gloss))
}

/** The nap of cloth (× its colour and the sun's): `ndv` = normal · eye, `ndl` = normal · sun. */
export function fuzz(gloss: number, ndv: number, ndl: number): number {
  return Math.pow(1 - clamp01(ndv), NAP_POWER) * clamp01(ndl * 0.5 + 0.5) * clothShare(gloss) * NAP_BRIGHT
}

const f = (n: number) => (Number.isInteger(n) ? n.toFixed(1) : String(n))

export const SHEEN_GLSL = /* glsl */ `
float sheenCloth(float gloss) { return 1.0 - smoothstep(${f(CLOTH_UP_TO[0])}, ${f(CLOTH_UP_TO[1])}, gloss); }
float sheenGlaze(float gloss) { return smoothstep(${f(GLAZE_FROM[0])}, ${f(GLAZE_FROM[1])}, gloss); }
float sheenHighlight(float gloss, float ndh, float ndl) {
  if (gloss <= 0.02) return 0.0;
  float lit = smoothstep(-0.05, 0.2, ndl);
  float soft = pow(max(0.0, ndh), 18.0 + 78.0 * gloss * gloss) * gloss * (0.25 + 0.85 * gloss);
  float crisp = smoothstep(${f(CRISP[0])}, ${f(CRISP[1])}, ndh) * ${f(CRISP_BRIGHT)};
  return lit * mix(soft, max(soft, crisp), sheenGlaze(gloss));
}
float sheenFuzz(float gloss, float ndv, float ndl) {
  return pow(1.0 - clamp(ndv, 0.0, 1.0), ${f(NAP_POWER)}) * clamp(ndl * 0.5 + 0.5, 0.0, 1.0) * sheenCloth(gloss) * ${f(NAP_BRIGHT)};
}
`
