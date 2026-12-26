/** Things of the shop one has taken a liking to: they come first in the catalogue, and one hears when they are brought (pure, tested in tests/plugins/shop/liked.test.ts). */

/** A shelf as the catalogue lists it. */
export interface Part<G> {
  id: string
  /** A text key. */
  name: string
  goods: G[]
}

/** The day's shelves with what is liked taken out of them and put first. */
export function likedFirst<G extends { id: string }>(shelves: ReadonlyArray<Part<G>>, liked: readonly string[], title: string): Part<G>[] {
  const mine = shelves.flatMap((s) => s.goods.filter((g) => liked.includes(g.id)))
  if (!mine.length) return [...shelves]
  const rest = shelves.map((s) => ({ ...s, goods: s.goods.filter((g) => !liked.includes(g.id)) }))
  return [{ id: 'liked', name: title, goods: mine }, ...rest.filter((s) => s.goods.length)]
}

/** What is liked and not among the goods today. */
export const awaited = (liked: readonly string[], goods: ReadonlyArray<{ id: string }>): string[] => liked.filter((id) => !goods.some((g) => g.id === id))

/** With this thing liked, or not any more. */
export const toggled = (liked: readonly string[], id: string): string[] => (liked.includes(id) ? liked.filter((x) => x !== id) : [...liked, id])
