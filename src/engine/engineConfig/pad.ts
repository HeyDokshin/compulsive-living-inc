import { z } from 'zod'

/** Playing with a gamepad. */
export const padConfig = z
  .object({
    deadzone: z.number().min(0).max(0.8).default(0.22).meta({ step: 0.01 }),
    /** A direction held in a window goes on after this long, then this often (s). */
    repeat: z
      .object({
        after: z.number().min(0.1).max(2).default(0.4).meta({ label: 'repeat after (s)', step: 0.05 }),
        every: z.number().min(0.02).max(1).default(0.11).meta({ label: 'repeat every (s)', step: 0.01 }),
      })
      .prefault({}),
    /** The right stick scrolls a window this fast (pixels a second). */
    scrollSpeed: z.number().min(100).max(5000).default(900).meta({ label: 'scroll speed', step: 50 }),
  })
  .prefault({})
