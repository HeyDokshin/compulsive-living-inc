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

  // Sun rises at 6, peaks at 12, sets at 18. At night the moon takes the opposite arc.
  const dayPhase = (h - 6) / 12
  const isNight = dayPhase < 0 || dayPhase > 1
  const phase = isNight ? ((h + 6) % 24) / 12 : dayPhase
  // never quite down: a low sun still throws long shadows (golden hour), it doesn't graze the ground
  const elevation = (Math.max(minElevationDeg, Math.sin(phase * Math.PI) * maxElevationDeg) * Math.PI) / 180
  const az = ((azimuthDeg + (phase - 0.5) * sweepDeg) * Math.PI) / 180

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
