/** How a piece is written in content (`decor.pieces.json5`); what its fields mean: `PieceDef`. */
import { z } from '@sdk'
import { MovesSchema } from './moving'

export const PieceSchema = z.looseObject({
  id: z.string(),
  tags: z.array(z.string()).optional(),
  name: z.string(),
  description: z.string().optional(),
  model: z.string(),
  price: z.number().int().min(0).default(100),
  stack: z.number().int().min(1).default(1),
  blocker: z.boolean().default(true),
  /** Something round on its spot (a post, a pot): one walks past its sides, this far from its middle. */
  round: z.number().min(0.05).max(0.49).optional(),
  layer: z.enum(['floor', 'rug', 'top', 'wall']).default('floor'),
  tall: z.number().min(0).max(8).optional(),
  surface: z.number().min(0).max(2).default(0),
  indoor: z.boolean().default(false),
  push: z.boolean().default(false),
  size: z.tuple([z.number().min(0.2).max(4), z.number().min(0.2).max(4)]).optional(),
  unique: z.boolean().default(false),
  given: z.boolean().default(false),
  glow: z
    .object({
      color: z.string(),
      size: z.number().default(2),
      x: z.number().default(0),
      y: z.number().default(1),
      z: z.number().default(0),
      flicker: z.boolean().default(false),
      shade: z.boolean().default(false),
    })
    .optional(),
  sound: z.object({ id: z.string(), every: z.number().min(0.1).default(1), jitter: z.number().min(0).default(0) }).optional(),
  moves: MovesSchema.optional(),
  parts: z
    .array(z.object({ zone: z.enum(['a', 'b', 'c']), kind: z.enum(['wood', 'cloth', 'metal']), label: z.string(), main: z.boolean().default(false) }))
    .min(1)
    .optional(),
  variants: z
    .array(
      z.object({
        id: z.string(),
        name: z.string().default(''),
        palette: z.record(z.string(), z.string()).default({}),
        choice: z.record(z.string(), z.string()).optional(),
      }),
    )
    .min(1),
})
