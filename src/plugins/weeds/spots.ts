/** Where weeds come up (pure: tested without the game). */

export interface SpotQuery {
  /** The island's seed and the day: the same island on the same day grows the same weeds. */
  seed: number
  day: number
  sizeX: number
  sizeZ: number
  /** How many to find, at most. */
  want: number
  /** Can a weed come up in this cell (the right ground, nothing there, …)? */
  ok(x: number, z: number): boolean
  /** Cells kept clear along the island's edge. */
  margin: number
  /** How many cells to look at before giving up (a crowded island has few free ones). */
  tries: number
}

/** Distinct cells for new weeds, in the order found (deterministic per seed and day). */
export function chooseSpots(q: SpotQuery): Array<{ x: number; z: number }> {
  let s = (q.seed ^ Math.imul(q.day + 1, 0x9e3779b1) ^ 0x3eed) >>> 0
  const rand = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296
  const out: Array<{ x: number; z: number }> = []
  const taken = new Set<number>()
  const spanX = q.sizeX - q.margin * 2
  const spanZ = q.sizeZ - q.margin * 2
  if (spanX <= 0 || spanZ <= 0) return out
  for (let i = 0; i < q.tries && out.length < q.want; i++) {
    const x = q.margin + Math.floor(rand() * spanX)
    const z = q.margin + Math.floor(rand() * spanZ)
    const key = x * 65536 + z
    if (taken.has(key) || !q.ok(x, z)) continue
    taken.add(key)
    out.push({ x, z })
  }
  return out
}

/** How many come up today: a few each morning, never past the island's limit. */
export function growToday(have: number, perDay: number, max: number): number {
  return Math.max(0, Math.min(perDay, max - have))
}
