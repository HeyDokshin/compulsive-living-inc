import { z } from 'zod'

export const uiConfig = z
  .object({
    /** The interface's size by itself ("auto" in the settings): as drawn in a window this large or smaller, bigger with it up to `most` times. */
    autoScale: z
      .object({
        width: z.number().int().min(640).max(4000).default(1440).meta({ label: 'drawn for a width', step: 10 }),
        height: z.number().int().min(400).max(3000).default(860).meta({ label: 'drawn for a height', step: 10 }),
        most: z.number().min(1).max(3).default(1.6).meta({ step: 0.05 }),
        step: z.number().min(0.01).max(0.5).default(0.05).meta({ step: 0.01 }),
      })
      .prefault({}),
  })
  .prefault({})
