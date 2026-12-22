/**
 * Moonlight: the night's light follows how full the moon is — brighter under a full moon, dimmer at a new one, but
 * never so dark that the shapes of things and the way home are lost. Pure: no three.js.
 */

export interface MoonRules {
  /** The night's direct light at a new moon and at a full one (× the light curve's own). */
  dark: number
  bright: number
  /** Share of that change the light from all round takes (it keeps shapes readable). */
  ambient: number
}

const ramp = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** How the night's light is scaled at `sunHour` (0…24, sunrise at 6, sunset at 18) under a moon `full` (0…1), into `out`. */
export function moonlight(sunHour: number, full: number, r: MoonRules, out = { sun: 1, ambient: 1 }): { sun: number; ambient: number } {
  const night = Math.max(ramp(18.5, 20.5, sunHour), 1 - ramp(3.5, 5.5, sunHour))
  const k = night > 0 ? (r.dark + (r.bright - r.dark) * Math.min(1, Math.max(0, full)) - 1) * night : 0
  out.sun = 1 + k
  out.ambient = 1 + k * r.ambient
  return out
}

/** The moon outshines it: under a full moon this much of the sea's glow is lost. */
const MOON_HIDES_GLOW = 0.6

/**
 * How brightly the sea's surf glows tonight (0…1): on the nights `roll` (0…1, the night's own) falls under `nights`,
 * as dark as it is (`dark`, 0…1), dimmer under a fuller moon (`full`, 0…1).
 */
export function seaGlowTonight(roll: number, dark: number, full: number, r: { nights: number; bright: number }): number {
  if (roll >= r.nights || dark <= 0) return 0
  return dark * (1 - MOON_HIDES_GLOW * Math.min(1, Math.max(0, full))) * r.bright
}
