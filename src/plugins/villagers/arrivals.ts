/**
 * Who moves in next. Neighbours with a story to tell come first and may move in though the island is
 * full — but not one after another: while there is room, every second newcomer is one without a story,
 * so the rest of the island's people are met too (HEY-165).
 */
export interface ArrivalCount {
  /** Living here: those who come first (with a story), and the others. */
  firstHere: number
  othersHere: number
  /** Not here yet. */
  firstWaiting: number
  othersWaiting: number
  /** The island has a free place. */
  room: boolean
  /** Those who come first may move in though it is full. */
  firstOverLimit: boolean
}

export function nextArrival(c: ArrivalCount): 'first' | 'other' | null {
  const first = c.firstWaiting > 0 && (c.room || c.firstOverLimit)
  const other = c.othersWaiting > 0 && c.room
  // (the others catch up with those who came first, then the turns alternate)
  if (first && other) return c.othersHere < c.firstHere ? 'other' : 'first'
  return first ? 'first' : other ? 'other' : null
}
