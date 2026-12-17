/** What a neighbour may tuck into a letter. Pure. */
import type { ItemDef } from '@sdk'

/** Never in letters: rare versions turn up by luck when a gift is taken, furniture to one's taste is made to order. */
export const LETTER_SKIP = ['#decor:rare', '#decor:unique', '#decor:combo', '#decor:combo_rare']

/** Goods worth something with any of the `tags` and none of the `skip` ones. */
export function letterGifts(
  items: { all(): ItemDef[]; isTagged(id: string, tag: string): boolean },
  tags: readonly string[],
  skip: readonly string[],
): ItemDef[] {
  const has = (id: string, list: readonly string[]) => list.some((t) => items.isTagged(id, t))
  return items.all().filter((i) => (i.price ?? 0) > 0 && has(i.id, tags) && !has(i.id, skip))
}
