/** Things sold in a finish of their own: a shelf with `finishes` (pure, tested in tests/plugins/shop/finishes.test.ts). */
import { FinishSchema, hash01, z, type Finish } from '@sdk'

export const ShelfFinishSchema = z.object({
  finish: FinishSchema,
  /** What it is called after the thing's name (a text key). */
  name: z.string(),
  /** How many times dearer it makes the thing. */
  markup: z.number().positive().default(1),
})
export interface ShelfFinish {
  finish: Finish
  name: string
  markup: number
}

/** The finish a thing comes in that day: the same all day, for everybody on the island. */
export function finishOfDay(finishes: readonly ShelfFinish[] | undefined, seed: number, day: number, id: string): ShelfFinish | undefined {
  return finishes?.[Math.floor(hash01(seed, day, `finish:${id}`, 0) * finishes.length)]
}
