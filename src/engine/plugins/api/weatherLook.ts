import * as THREE from 'three'
import type { Game } from '../../Game'

/** What `render.weather.set` takes (see its doc in `render.ts`). */
export interface WeatherLook {
  snow?: number
  ice?: number
  litter?: number
  litterColors?: [string, string]
  stars?: number
  wet?: number
  wetOpen?: number
  wetShade?: number
  rain?: number
  /** How hard it snows now: the prints of feet fill up. */
  snowfall?: number
  frost?: number
  clouds?: number
  /** Weather coverage before daylight and shadow strength. */
  cloudCover?: number
  overcast?: number
  mist?: number
  pools?: number
  seaGlow?: number
  lawn?: string
}

type Rgb = [number, number, number]
type Level = Exclude<keyof WeatherLook, 'litterColors' | 'lawn'>
const color = new THREE.Color()
/** How to put a colour back as it is now (it is written in place). */
const keepRgb = (at: Rgb) => {
  const [r, g, b] = at
  return () => void ((at[0] = r), (at[1] = g), (at[2] = b))
}

/**
 * The weather's look as one plugin sets it. Whatever the plugin changed goes back to what it was before its first
 * change when the plugin unloads: a season or a sky turned off leaves no snow and no clouds behind.
 */
export function createWeatherLook(game: Game, track: (undo: () => void) => unknown) {
  // (where each level lives; built on first use, the renderer keeps these objects for good)
  let levels: Record<Level, { value: number }> | undefined
  const slots = () => {
    if (levels) return levels
    const r = game.renderer
    const u = r.uniforms.terrain
    const field = (key: 'clouds' | 'cloudCover' | 'overcast' | 'mist') => ({
      get value() {
        return r[key]
      },
      set value(v: number) {
        r[key] = v
      },
    })
    return (levels = {
      snow: u.uSnow,
      ice: u.uIce,
      litter: u.uLitter,
      stars: u.uStars,
      wet: u.uWetness,
      wetOpen: u.uWetOpen,
      wetShade: u.uWetShade,
      rain: u.uRain,
      frost: r.uniforms.style.uFrost,
      seaGlow: r.uniforms.water.uSeaGlow,
      clouds: field('clouds'),
      cloudCover: field('cloudCover'),
      overcast: field('overcast'),
      mist: field('mist'),
      snowfall: {
        get value() {
          return r.cover.prints.snowfall
        },
        set value(v: number) {
          r.cover.prints.snowfall = v
        },
      },
      pools: {
        get value() {
          return r.mistPools.amount
        },
        set value(v: number) {
          r.mistPools.amount = v
        },
      },
    })
  }
  const undo = new Map<string, () => void>()
  /** Before the plugin's first change of `key`: how to put it back. */
  const keep = (key: string, back: () => void) => {
    if (!undo.size) track(() => undo.forEach((put) => put()))
    undo.set(key, back)
  }

  return {
    set(c: WeatherLook): void {
      const at = slots()
      const u = game.renderer.uniforms.terrain
      for (const key in c) {
        const value = c[key as keyof WeatherLook]
        if (value === undefined) continue
        if (key === 'lawn') {
          if (!undo.has(key)) keep(key, keepRgb(u.uLawnTint.value))
          color.set(c.lawn!).toArray(u.uLawnTint.value)
        } else if (key === 'litterColors') {
          if (!undo.has(key)) {
            const a = keepRgb(u.uLitterA.value)
            const b = keepRgb(u.uLitterB.value)
            keep(key, () => (a(), b()))
          }
          color.set(c.litterColors![0]).toArray(u.uLitterA.value)
          color.set(c.litterColors![1]).toArray(u.uLitterB.value)
        } else {
          const slot = at[key as Level]
          if (!slot) continue
          if (!undo.has(key)) {
            const was = slot.value
            keep(key, () => void (slot.value = was))
          }
          // (rain may pass 1: how hard it comes down)
          slot.value = key === 'rain' ? Math.max(0, value as number) : Math.max(0, Math.min(1, value as number))
        }
      }
    },
    daylight(hours: { sunrise: number; sunset: number } | null): void {
      if (!undo.has('daylight')) {
        const was = game.daylight
        keep('daylight', () => void (game.daylight = was))
      }
      game.daylight = hours && { sunrise: hours.sunrise, sunset: hours.sunset }
    },
    mistPools(map: { sizeX: number; sizeZ: number; data: Uint8Array } | null): void {
      if (!undo.has('mistPools')) keep('mistPools', () => game.renderer.mistPools.set(null))
      game.renderer.mistPools.set(map)
    },
    wind(strength: number): void {
      const slot = game.renderer.uniforms.style.uWind
      if (!undo.has('wind')) {
        const was = slot.value
        keep('wind', () => void (slot.value = was))
      }
      slot.value = strength
    },
  }
}
