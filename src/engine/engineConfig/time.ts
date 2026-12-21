import { z } from 'zod'

/** The game clock (see TimeService). */
export const timeConfig = z
  .object({
    /** real: device clock (days pass while away) · scaled: fast clock while playing · frozen: fixed hour */
    mode: z.enum(['real', 'scaled', 'frozen']).default('real'),
    /** scaled mode: game seconds per real second (60 → a day in 24 minutes). */
    scale: z.number().min(1).max(3600).default(60).meta({ step: 1 }),
    frozenHour: z.number().min(0).max(24).default(10).meta({ label: 'frozen hour', step: 0.25 }),
    hemisphere: z.enum(['north', 'south']).default('north'),
    /** At most this many missed days are simulated after being away. */
    maxCatchUpDays: z.number().int().min(0).max(365).default(30).meta({ label: 'max catch-up days', step: 1 }),
    /** The light follows the clock (off: light.time is set by hand). */
    drivesLight: z.boolean().default(true).meta({ label: 'clock drives light' }),
  })
  .prefault({})
