import { z } from 'zod'
import { DEFAULT_LIGHT_KEYS } from '../render/lightKeys'

export const lightConfig = z
  .object({
    dayCycle: z.boolean().default(true).meta({ label: 'day cycle' }),
    /** The hour of light: as if the sun rose at 6 and set at 18 (the clock's hour goes through `sunrise` and `sunset` first). */
    time: z.number().min(0).max(24).default(10).meta({ label: 'time (h)', step: 0.1 }),
    /** When the sun comes up and goes down by the clock, unless the weather says otherwise (`render.weather.daylight`). */
    sunrise: z.number().min(0).max(12).default(6).meta({ step: 0.25 }),
    sunset: z.number().min(12).max(24).default(20).meta({ step: 0.25 }),
    timeSpeed: z.number().min(0).max(4).default(0).meta({ label: 'hours / sec', step: 0.05 }),
    maxElevation: z.number().min(10).max(90).default(38).meta({ label: 'max sun elevation°', step: 1 }),
    /** The lowest the sun (and moon) goes: low enough for long golden-hour shadows, not endless ones. */
    minElevation: z.number().min(1).max(45).default(26).meta({ label: 'min sun elevation°', step: 0.5 }),
    keys: z
      .array(
        z.object({
          t: z.number(),
          sun: z.string(),
          sunIntensity: z.number(),
          sky: z.string(),
          ground: z.string(),
          ambient: z.number(),
          background: z.string(),
        }),
      )
      .min(1)
      .default(DEFAULT_LIGHT_KEYS),
    sunColor: z.string().default('#fff4e0').meta({ color: true }),
    sunIntensity: z.number().min(0).max(6).default(2.2).meta({ step: 0.05 }),
    /** Where the sun stands at noon. The view looks from 45°, so 135° is light from the side: shadows lie across the picture, not behind what throws them. */
    sunAzimuth: z.number().min(0).max(360).default(135).meta({ label: 'sun azimuth°', step: 1 }),
    /** How far round the sun goes from dawn to dusk: narrow enough to stay side light all day. */
    sunSweep: z.number().min(0).max(180).default(60).meta({ label: 'sun sweep°', step: 1 }),
    sunElevation: z.number().min(5).max(90).default(55).meta({ label: 'sun elevation°', step: 1 }),
    skyColor: z.string().default('#cfe8ff').meta({ color: true }),
    groundColor: z.string().default('#7a6a52').meta({ color: true }),
    ambientIntensity: z.number().min(0).max(4).default(1.1).meta({ step: 0.05 }),
  })
  .prefault({})
