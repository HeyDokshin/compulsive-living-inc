import { clamp, dot, float, Fn, max, mix, pow, smoothstep, vec3 } from 'three/tsl'
import type { Node } from 'three/webgpu'
import {
  CLOTH_UP_TO,
  CRISP,
  CRISP_BRIGHT,
  DULL_UP_TO,
  FULL_SUN,
  GLAZE_FROM,
  HIGHLIGHT_LIT,
  NAP_BRIGHT,
  NAP_POWER,
  NO_SUN,
  SOFT_BRIGHT,
  SOFT_POWER,
  SUN_LUMA,
  TERMINATOR,
} from '../sheen'

/**
 * How a thing answers the light (sheen.ts, where it is said what for) as nodes: the same names, the same order of what they
 * are given, the same numbers. They read no uniforms, so each is a function of its own in the shader.
 */
type F = Node<'float'>
type V3 = Node<'vec3'>

const named = <A extends Record<string, 'float' | 'vec3'>>(name: string, takes: A) => ({
  name,
  type: 'float',
  inputs: Object.entries(takes).map(([name, type]) => ({ name, type })),
})

/** How much of a part is cloth, and how much is glaze. */
export const sheenCloth = (gloss: F): F => smoothstep(...CLOTH_UP_TO, gloss).oneMinus()
export const sheenGlaze = (gloss: F): F => smoothstep(...GLAZE_FROM, gloss)

/** The sun's highlight (× its colour): normal · half vector, normal · sun. */
export const sheenHighlight = Fn(([gloss, ndh, ndl]: [F, F, F]) => {
  const lit = smoothstep(...HIGHLIGHT_LIT, ndl)
  const soft = pow(max(ndh, 0), gloss.mul(gloss).mul(SOFT_POWER[1]).add(SOFT_POWER[0])).mul(gloss).mul(gloss.mul(SOFT_BRIGHT[1]).add(SOFT_BRIGHT[0])).toVar()
  const crisp = smoothstep(...CRISP, ndh).mul(CRISP_BRIGHT)
  const shines = lit.mul(mix(soft, max(soft, crisp), sheenGlaze(gloss))).toVar()
  return gloss.greaterThan(DULL_UP_TO).select(shines, float(0))
}).setLayout(named('sheenHighlight', { gloss: 'float', ndh: 'float', ndl: 'float' })) as unknown as (gloss: F, ndh: F, ndl: F) => F

/** How much darker a figure is where the sun does not reach it (× its lit colour). */
export const sheenForm = Fn(([ndl, shadow, sun, strength]: [F, F, F, F]) => {
  const lit = smoothstep(...TERMINATOR, ndl).mul(clamp(shadow, 0, 1))
  return strength
    .mul(clamp(sun, 0, 1))
    .mul(lit.oneMinus())
    .oneMinus()
}).setLayout(named('sheenForm', { ndl: 'float', shadow: 'float', sun: 'float', strength: 'float' })) as unknown as (ndl: F, shadow: F, sun: F, strength: F) => F

/** The same by the sun's light: `lit` as it arrives here (its shadow in it), `full` as it left the sun. */
export const sheenFormOf = Fn(([ndl, lit, full, strength]: [F, V3, V3, F]) => {
  const luma = vec3(...SUN_LUMA)
  const all = dot(full, luma).toVar()
  // (what is not taken is worked out too: never by nothing)
  const left = dot(lit, luma).div(max(all, NO_SUN)).toVar()
  const shadow = all.greaterThan(NO_SUN).select(left, float(1)) as unknown as F
  return sheenForm(ndl, shadow, all.div(FULL_SUN), strength)
}).setLayout(named('sheenFormOf', { ndl: 'float', lit: 'vec3', full: 'vec3', strength: 'float' })) as unknown as (ndl: F, lit: V3, full: V3, strength: F) => F

/** The nap of cloth (× its colour and the sun's): normal · eye, normal · sun. */
export const sheenFuzz = Fn(([gloss, ndv, ndl]: [F, F, F]) =>
  pow(clamp(ndv, 0, 1).oneMinus(), NAP_POWER)
    .mul(clamp(ndl.mul(0.5).add(0.5), 0, 1))
    .mul(sheenCloth(gloss))
    .mul(NAP_BRIGHT),
).setLayout(named('sheenFuzz', { gloss: 'float', ndv: 'float', ndl: 'float' })) as unknown as (gloss: F, ndv: F, ndl: F) => F
