import { Color } from 'three'

export interface LightKey {
  /** Hour 0..24. */
  t: number
  sun: string
  sunIntensity: number
  sky: string
  ground: string
  ambient: number
  background: string
}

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

/** Interpolate the keyframe curve at `hour` (wraps around midnight) into `out`; the sun stays at least `minElevationDeg` up. */
export function sampleLight(
  keys: LightKey[],
  hour: number,
  azimuthDeg: number,
  maxElevationDeg: number,
  out = createLightState(),
  minElevationDeg = maxElevationDeg * 0.12,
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
  const az = ((azimuthDeg + (phase - 0.5) * 140) * Math.PI) / 180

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

/** Soft, warm storybook day: lavender nights, peach mornings, sunlit noon, warm golden-hour sunset with cool sky-blue shadow fill. */
export const DEFAULT_LIGHT_KEYS: LightKey[] = [
  { t: 0, sun: '#b3c0ff', sunIntensity: 0.55, sky: '#9eaaf0', ground: '#5d5880', ambient: 1.4, background: '#36407a' },
  { t: 4.5, sun: '#bfc8ff', sunIntensity: 0.5, sky: '#a6b0f0', ground: '#625c84', ambient: 1.4, background: '#46508a' },
  { t: 6.3, sun: '#ffcca8', sunIntensity: 1.15, sky: '#e2dfff', ground: '#bfa792', ambient: 1.45, background: '#ffd4c4' },
  { t: 8.5, sun: '#ffebd0', sunIntensity: 1.75, sky: '#cde4ff', ground: '#c2b299', ambient: 1.45, background: '#b5e2f4' },
  { t: 12, sun: '#ffeed6', sunIntensity: 1.9, sky: '#d0e7ff', ground: '#c6b69d', ambient: 1.5, background: '#aee0f4' },
  { t: 16, sun: '#ffdfa8', sunIntensity: 2.05, sky: '#cfe0ff', ground: '#c4b196', ambient: 1.45, background: '#c4e0f0' },
  // golden hour: warm low sun against a clean cool-periwinkle sky fill so snow & grass shadows stay crisp and blue, never muddy grey
  { t: 17.4, sun: '#ffc98c', sunIntensity: 2.3, sky: '#d9e0ff', ground: '#c9ad93', ambient: 1.45, background: '#ffd6bc' },
  { t: 18.2, sun: '#ffb896', sunIntensity: 1.65, sky: '#e2d8f5', ground: '#c2a0a8', ambient: 1.42, background: '#ffc2c8' },
  { t: 19.6, sun: '#c9b0ff', sunIntensity: 0.65, sky: '#a596e0', ground: '#625878', ambient: 1.25, background: '#7468b8' },
]
