/** The room a character takes as it stands (half, blocks): to its sides with its arms, before and behind it. */
export type Breadth = Readonly<{ side: number; front: number }>

/** …of one made `by` times as large as its model, by what the model's data says. */
const made = new WeakMap<Breadth, Map<number, Breadth>>()

/** `wide` for one `by` times as large. Asked of everyone near by every tick: the same record for the same size. */
export function breadthOf(wide: Breadth, by: number): Breadth {
  if (by === 1) return wide
  let sizes = made.get(wide)
  if (!sizes) made.set(wide, (sizes = new Map()))
  let own = sizes.get(by)
  if (!own) sizes.set(by, (own = { side: wide.side * by, front: wide.front * by }))
  return own
}
