import { z } from 'zod'

export const modsConfig = z
  .object({
    /** A mod may unpack to this much. */
    maxMegabytes: z.number().min(1).max(512).default(64).meta({ label: 'max size (MB)', step: 1 }),
  })
  .prefault({})
