import { z } from 'zod'

export const saveConfig = z
  .object({
    /** Minutes between autosaves of the island (0 = off). Also saves when the tab is hidden. */
    autosaveMinutes: z.number().min(0).max(60).default(2).meta({ label: 'autosave (min)', step: 0.5 }),
    /** Continue the most recent save on start. */
    autoLoad: z.boolean().default(true).meta({ label: 'continue last save' }),
  })
  .prefault({})
