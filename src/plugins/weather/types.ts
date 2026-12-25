/** What the weather is made of: its types (data), what it tells other plugins, the look that eases from one to the next. */
import { type RegistryEntry } from '@sdk'
import { type SeasonName } from './forecast'
import { type Ground } from './ground'

export interface WeatherDef extends RegistryEntry {
  name: string
  icon: string
  night?: { name: string; icon: string }
  /** WMO weather codes it stands for. */
  codes: number[]
  weights: Partial<Record<SeasonName, number>>
  hours: Array<[number, number, number]>
  light: { sun: number; ambient: number; tint?: string; tintAmount: number }
  precipitation: 'none' | 'rain' | 'snow'
  intensity: number
  mist: number
  lightning: boolean
  wind: number
  /** Rime grows on the ground (0…1). */
  frost: number
  /** Shadows of passing clouds on the ground (0…1). */
  clouds: number
  /** How much of the sky clouds cover (0…1); as `clouds` if not said. */
  cover?: number
  waters: boolean
}

export interface WeatherForecast {
  /** Weather right now. */
  current(): WeatherDef | undefined
  /** Did watering weather (rain) happen on that game day? */
  rainedOn(dayIndex: number): boolean
  /** Is it the real weather outside (and not the island's own)? */
  live(): boolean
  /** Real temperature (°C), when known. */
  temperature(): number | null
  /** 0 = still … 1 = a strong wind. */
  wind(): number
  /** What the last hours left on the ground (0…1 each): water, fresh snow, rime. Read it, don't keep it. */
  ground(): Readonly<Ground>
}

declare module '@sdk' {
  interface Registries {
    'weather:types': WeatherDef
  }
  interface Services {
    'weather:forecast': WeatherForecast
  }
  interface GameEvents {
    'weather:changed': { id: string }
  }
  interface GameHooks {
    /** How misty it is where the player is (0…1): a place may add its own mist to the day's. */
    'weather:mist': { value: number; ctx: Record<string, never> }
  }
}

/** Everything about the weather that eases from one to the next. */
export interface Look {
  sun: number
  ambient: number
  tint: number
  rain: number
  snow: number
  mist: number
  wind: number
}
