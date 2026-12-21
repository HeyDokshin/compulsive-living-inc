import { z } from 'zod'

/** World shape. Changing any value regenerates the world. */
export const WorldConfigSchema = z.object({
  seed: z
    .number()
    .int()
    .min(0)
    .max(2 ** 31 - 1)
    .default(12345)
    .meta({ step: 1 }),
  chunksX: z.number().int().min(1).max(32).default(8).meta({ label: 'chunks X', step: 1 }),
  chunksZ: z.number().int().min(1).max(32).default(8).meta({ label: 'chunks Z', step: 1 }),
  height: z.number().int().min(8).max(128).default(32).meta({ step: 1 }),
  /** Y a walker stands at on the lowest land (level 1). The sea surface is level with it. */
  ground: z.number().int().min(2).max(64).default(8).meta({ step: 1 }),
  /**
   * Levels one can stand on, from the ground up. The last one only holds things put on top of the
   * highest blocks, so blocks are built at most `levels - 1` high.
   */
  levels: z.number().int().min(2).max(16).default(5).meta({ step: 1 }),
  /** How many blocks raised land stands over the ground (2: no climbing it without a ladder). Islands made before 0.50 have 1. */
  tier: z.number().int().min(1).max(3).default(2).meta({ label: 'tier height', step: 1 }),
  /**
   * Y of the sea surface, if not level with the ground. Islands made before 0.16 stood one block above
   * the sea (their saves get `ground: 9, sea: 8`).
   */
  sea: z.number().int().min(1).max(64).optional(),
})
export type WorldConfig = z.infer<typeof WorldConfigSchema>
