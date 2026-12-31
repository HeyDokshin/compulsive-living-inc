/**
 * How a thing answers the light, by the `gloss` of its part (a model's palette character → 0…1):
 * - cloth (about 0): no highlight at all, a wide soft nap towards its edges where the sun reaches;
 * - wood, leather (the middle): a soft, wide, weak highlight;
 * - glaze, glass, polished metal (0.8 and up): a bright highlight with a clean edge on top of it.
 * And how deep the shade lies on a figure's far side and under its own shadow (`formShade`).
 * Unmarked parts (0.08…0.12) are neither cloth nor glaze: they look as they always did.
 * The same numbers on the CPU (tested) and in the shaders (`SHEEN_GLSL`; as nodes: nodes/sheen.ts).
 */
export const CLOTH_UP_TO = [0.02, 0.07] as const
export const GLAZE_FROM = [0.78, 0.9] as const
/** No highlight at all up to this gloss. */
export const DULL_UP_TO = 0.02
/** Normal · sun from where the highlight starts to where it is full. */
export const HIGHLIGHT_LIT = [-0.05, 0.2] as const
/** The soft highlight: how narrow (a power of n·h) and how bright, a + b × gloss² and gloss × (a + b × gloss). */
export const SOFT_POWER = [18, 78] as const
export const SOFT_BRIGHT = [0.25, 0.85] as const
/** The clean highlight: n·h from where it starts to where it is full, and how bright. */
export const CRISP = [0.984, 0.99] as const
export const CRISP_BRIGHT = 0.95
/** The nap: how wide (a power of 1 − n·v), how bright. */
export const NAP_POWER = 1.6
export const NAP_BRIGHT = 0.2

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
  if (gloss <= DULL_UP_TO) return 0
  const lit = smoothstep(HIGHLIGHT_LIT[0], HIGHLIGHT_LIT[1], ndl)
  const soft = Math.pow(Math.max(0, ndh), SOFT_POWER[0] + SOFT_POWER[1] * gloss * gloss) * gloss * (SOFT_BRIGHT[0] + SOFT_BRIGHT[1] * gloss)
  const crisp = smoothstep(CRISP[0], CRISP[1], ndh) * CRISP_BRIGHT
  return lit * (soft + (Math.max(soft, crisp) - soft) * glazeShare(gloss))
}

/** The nap of cloth (× its colour and the sun's): `ndv` = normal · eye, `ndl` = normal · sun. */
export function fuzz(gloss: number, ndv: number, ndl: number): number {
  return Math.pow(1 - clamp01(ndv), NAP_POWER) * clamp01(ndl * 0.5 + 0.5) * clothShare(gloss) * NAP_BRIGHT
}

/** Where the sun's side goes over into the far one (normal · sun). */
export const TERMINATOR = [-0.2, 0.7] as const
/** The brightness of the sun's light (linear) from which the shade is as deep as it gets. */
export const FULL_SUN = 1.5
/** How bright a light looks, by its colours; and what is no light at all. */
export const SUN_LUMA = [0.2126, 0.7152, 0.0722] as const
export const NO_SUN = 0.0001

/**
 * How much darker a figure is where the sun does not reach it (× its lit colour): on the side turned
 * from the sun (`ndl` = normal · sun) and under its own shadow (`shadow`: 1 in the light … 0 in shade).
 * `sun`: how bright the sun is (0 none … 1 and up full), `strength`: how deep the shade goes.
 */
export function formShade(ndl: number, shadow: number, sun: number, strength: number): number {
  const lit = smoothstep(TERMINATOR[0], TERMINATOR[1], ndl) * clamp01(shadow)
  return 1 - strength * clamp01(sun) * (1 - lit)
}

const f = (n: number) => (Number.isInteger(n) ? n.toFixed(1) : String(n))

export const SHEEN_GLSL = /* glsl */ `
#ifndef SHEEN
#define SHEEN
float sheenCloth(float gloss) { return 1.0 - smoothstep(${f(CLOTH_UP_TO[0])}, ${f(CLOTH_UP_TO[1])}, gloss); }
float sheenGlaze(float gloss) { return smoothstep(${f(GLAZE_FROM[0])}, ${f(GLAZE_FROM[1])}, gloss); }
float sheenHighlight(float gloss, float ndh, float ndl) {
  if (gloss <= ${f(DULL_UP_TO)}) return 0.0;
  float lit = smoothstep(${f(HIGHLIGHT_LIT[0])}, ${f(HIGHLIGHT_LIT[1])}, ndl);
  float soft = pow(max(0.0, ndh), ${f(SOFT_POWER[0])} + ${f(SOFT_POWER[1])} * gloss * gloss) * gloss * (${f(SOFT_BRIGHT[0])} + ${f(SOFT_BRIGHT[1])} * gloss);
  float crisp = smoothstep(${f(CRISP[0])}, ${f(CRISP[1])}, ndh) * ${f(CRISP_BRIGHT)};
  return lit * mix(soft, max(soft, crisp), sheenGlaze(gloss));
}
float sheenForm(float ndl, float shadow, float sun, float strength) {
  float lit = smoothstep(${f(TERMINATOR[0])}, ${f(TERMINATOR[1])}, ndl) * clamp(shadow, 0.0, 1.0);
  return 1.0 - strength * clamp(sun, 0.0, 1.0) * (1.0 - lit);
}
// lit: the sun as it arrives here (its shadow in it); full: as it left the sun
float sheenFormOf(float ndl, vec3 lit, vec3 full, float strength) {
  const vec3 LUMA = vec3(${SUN_LUMA.join(', ')});
  float all = dot(full, LUMA);
  return sheenForm(ndl, all > ${NO_SUN} ? dot(lit, LUMA) / all : 1.0, all / ${f(FULL_SUN)}, strength);
}
float sheenFuzz(float gloss, float ndv, float ndl) {
  return pow(1.0 - clamp(ndv, 0.0, 1.0), ${f(NAP_POWER)}) * clamp(ndl * 0.5 + 0.5, 0.0, 1.0) * sheenCloth(gloss) * ${f(NAP_BRIGHT)};
}
#endif
`
