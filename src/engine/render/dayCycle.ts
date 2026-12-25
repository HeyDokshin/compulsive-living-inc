import { Color } from 'three'
import type { LightKey } from './lightKeys'

export { DEFAULT_LIGHT_KEYS, type LightKey } from './lightKeys'

export interface LightState {
  sun: Color
  sunIntensity: number
  sky: Color
  ground: Color
  ambient: number
  background: Color
  /** Unit direction *towards* the light (sun by day, moon by night). */
  dir: [number, number, number]
  isNight: boolean
  /** How gloomy the day is (0…1): the weather sets it, windows and lamps light up in it. */
  gloom: number
}

const a = new Color()
const b = new Color()
let sortedFor: LightKey[] | null = null
let sorted: LightKey[] = []

/** The hours the light keys are written for: the sun up at 6, down at 18. */
const KEY_SUNRISE = 6
const KEY_SUNSET = 18
/** A day or a night shorter than this (hours) is not a day: the clock's hour is taken as it is. */
const MIN_SPAN = 1

/**
 * The hour of light for the clock's `hour`: what the clock would read if the sun rose at 6 and set at 18, as the
 * light keys have it. The day between `sunrise` and `sunset` is laid over 6…18, the night over 18…6.
 */
export function sunHour(hour: number, sunrise: number, sunset: number): number {
  const day = sunset - sunrise
  if (!(day >= MIN_SPAN && 24 - day >= MIN_SPAN)) return hour
  const h = ((hour % 24) + 24) % 24
  const since = (((h - sunrise) % 24) + 24) % 24
  if (since <= day) return KEY_SUNRISE + (since / day) * (KEY_SUNSET - KEY_SUNRISE)
  return (KEY_SUNSET + ((since - day) / (24 - day)) * (24 - (KEY_SUNSET - KEY_SUNRISE))) % 24
}

/** How far the night has come at an hour of light (0: the sun is up … 1: an hour and a half after it is down). */
export function nightShare(hour: number): number {
  const h = ((hour % 24) + 24) % 24
  const k = Math.min(1, Math.max(0, (h > KEY_SUNSET ? h - KEY_SUNSET : KEY_SUNRISE - h) / DUSK))
  return k * k * (3 - 2 * k)
}
const DUSK = 1.5

/** A reusable result object (sampleLight writes into it — no allocations per frame). */
export function createLightState(): LightState {
  return {
    sun: new Color(),
    sunIntensity: 0,
    sky: new Color(),
    ground: new Color(),
    ambient: 0,
    background: new Color(),
    dir: [0, 1, 0],
    isNight: false,
    gloom: 0,
  }
}

/** Interpolate the keyframe curve at `hour` (wraps around midnight) into `out`; the sun stays at least `minElevationDeg` up and goes `sweepDeg` round from dawn to dusk. */
export function sampleLight(
  keys: LightKey[],
  hour: number,
  azimuthDeg: number,
  maxElevationDeg: number,
  out = createLightState(),
  minElevationDeg = maxElevationDeg * 0.12,
  sweepDeg = 60,
): LightState {
  if (sortedFor !== keys) {
    sortedFor = keys
    sorted = [...keys].sort((x, y) => x.t - y.t)
  }
  const h = ((hour % 24) + 24) % 24
  let i = sorted.findIndex((k) => k.t > h)
  if (i === -1) i = 0
  const next = sorted[i]!
  const prev = sorted[(i - 1 + sorted.length) % sorted.length]!
  const span = (next.t - prev.t + 24) % 24 || 24
  const k = ((h - prev.t + 24) % 24) / span

  const mix = (target: Color, p: string, n: string) => target.copy(a.set(p)).lerp(b.set(n), k)
  const lerp = (p: number, n: number) => p + (n - p) * k

  // Sun rises at 6, peaks at 12, sets at 18. At night the moon rises where the sun set and goes back the way it came:
  // the light that casts the shadows never jumps.
  const dayPhase = (h - 6) / 12
  const isNight = dayPhase < 0 || dayPhase > 1
  const phase = isNight ? ((h + 6) % 24) / 12 : dayPhase
  // never quite down: a low sun still throws long shadows (golden hour), it doesn't graze the ground
  const elevation = (Math.max(minElevationDeg, Math.sin(phase * Math.PI) * maxElevationDeg) * Math.PI) / 180
  const az = ((azimuthDeg + (isNight ? 0.5 - phase : phase - 0.5) * sweepDeg) * Math.PI) / 180

  mix(out.sun, prev.sun, next.sun)
  mix(out.sky, prev.sky, next.sky)
  mix(out.ground, prev.ground, next.ground)
  mix(out.background, prev.background, next.background)
  out.sunIntensity = lerp(prev.sunIntensity, next.sunIntensity)
  out.ambient = lerp(prev.ambient, next.ambient)
  out.dir[0] = Math.cos(elevation) * Math.sin(az)
  out.dir[1] = Math.sin(elevation)
  out.dir[2] = Math.cos(elevation) * Math.cos(az)
  out.isNight = isNight
  out.gloom = 0
  return out
}
