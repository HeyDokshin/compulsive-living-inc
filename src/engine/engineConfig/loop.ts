import { z } from 'zod'

export const loopConfig = z
  .object({
    tickRate: z.number().int().min(5).max(120).default(20).meta({ label: 'ticks / s', step: 1 }),
    timeScale: z.number().min(0).max(8).default(1).meta({ step: 0.05 }),
  })
  .prefault({})
