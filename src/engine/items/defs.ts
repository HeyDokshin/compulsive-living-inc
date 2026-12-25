import { z } from 'zod'

/**
 * An item that can sit in pockets or on the ground. Data-only: what it *does* comes from
 * interactions (`interactions` registry) that refer to it by id or tag.
 */
export const ItemDefSchema = z.looseObject({
  id: z.string(),
  tags: z.array(z.string()).optional(),
  name: z.string(),
  description: z.string().optional(),
  /** Max per pocket slot (tools: 1). */
  stack: z.number().int().min(1).max(999).default(10),
  /** Voxel model shown on the ground, in hands and as the icon. */
  model: z.string().optional(),
  /** Recolor the model's palette characters (e.g. one flower model, many colors). */
  palette: z.record(z.string(), z.string()).optional(),
  /** Icon fallback when there is no model: a block cube or a colored dot. */
  icon: z
    .object({
      block: z.string().optional(),
      color: z.string().optional(),
      /** How a model becomes an icon: isometric voxels, or a flat tilted sprite (default: sprite for tall thin models). */
      style: z.enum(['iso', 'sprite']).optional(),
    })
    .optional(),
  /** Seeds and the like: the item whose picture is on the packet. */
  pictures: z.string().optional(),
  /** How it sits in the hand: `grip` = the spot of the model held in the fist (sixteenths of a block, so a voxel of a 1/16 model); `tilt` (radians) tips the
   * top of the model forward (+) or back (−); `turn` (radians) turns it about its own height; `scale` multiplies the held size;
   * `second`: how far up the handle from there the other hand takes hold in a move made with both (sixteenths, down by minus);
   * `use`: the tilt while one works with it (`anim`), if another; `hang`: let down in the fist by `grip`, its bow (a can, a lantern).
   * A thing with no `grip` lies on the open palm. */
  held: z
    .object({
      grip: z.tuple([z.number(), z.number(), z.number()]).optional(),
      second: z.number().optional(),
      /** Where a line leaves the tool, in the same coordinates as grip. */
      tip: z.tuple([z.number(), z.number(), z.number()]).optional(),
      /** How much the tool lags behind a moving wrist (seconds) and kicks on contact (radians). */
      lag: z.number().min(0).max(0.1).optional(),
      recoil: z.number().min(0).max(0.8).optional(),
      tilt: z.number().default(0),
      turn: z.number().optional(),
      use: z.number().optional(),
      scale: z.number().positive().default(1),
      hang: z.boolean().optional(),
      /** How one moves using it, where the interaction doesn't say (default 'swing'). */
      anim: z.enum(['swing', 'chop', 'dig', 'water']).optional(),
    })
    .optional(),
  /** On the ground: `lie` lays the model down (default: yes for tall, thin models like tools);
   * `parcel`: a thing that is set out somewhere (furniture) lies about and is carried as a parcel —
   * the thing itself is only seen once it is set out (the parcel's ribbon takes its `palette`). */
  ground: z.object({ lie: z.boolean().optional(), parcel: z.boolean().optional() }).optional(),
  /** Sell price (economy stage). */
  price: z.number().int().min(0).optional(),
})
export type ItemDef = z.infer<typeof ItemDefSchema>
