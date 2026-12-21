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

/** Where the search for a villager's plot starts: the same for the same island and neighbour. */
export function homeSeed(worldSeed: number, id: string): number {
  return (worldSeed ^ Math.imul(id.length * 977 + id.charCodeAt(id.length - 1), 0x9e3779b1)) >>> 0
}

/**
 * A new island's first neighbours: the same for the same island (a seeded shuffle), those who come first
 * (`first`) and those with a skinned model before the rest. With `keepGuest`, one place stays for a
 * neighbour without a story when the rest would all be those who come first.
 */
export function firstNeighbours<V extends { id: string; skin?: string }>(
  all: readonly V[],
  worldSeed: number,
  first: readonly string[],
  count: number,
  keepGuest: boolean,
): V[] {
  let seed = (worldSeed ^ 0x5eed) >>> 0
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const pool = [...all].sort((a, b) => (a.id < b.id ? -1 : 1))
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[pool[i], pool[j]] = [pool[j]!, pool[i]!]
  }
  // (stable sorts: otherwise the shuffled order stays)
  const ranked = pool.sort((a, b) => Number(first.includes(b.id)) - Number(first.includes(a.id))).sort((a, b) => Number(!!b.skin) - Number(!!a.skin))
  const starters = ranked.slice(0, count)
  if (keepGuest && starters.length > 1 && starters.every((v) => first.includes(v.id))) {
    const guest = ranked.find((v) => !first.includes(v.id))
    if (guest) starters[starters.length - 1] = guest
  }
  return starters
}
