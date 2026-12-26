/**
 * Who has a place where in the museum (pure, tested in tests/plugins/museum/places.test.ts): everybody of a kind goes to a
 * case for where they live, in the order they are listed, so a gift always stands in the same place. There may be more of
 * them than cells (a mod's fish): then a cell has several, one more round after another.
 */
import type { CaseDef, SlotKind } from './layout'

export interface Dweller {
  id: string
  kind: string
  place?: readonly string[]
}

/** A case's cells as they are to be filled. */
export interface Shelf {
  def: CaseDef
  cells: number
}

/** For every shelf, who is at each of its cells. */
export function seat<T extends Dweller>(kind: SlotKind, all: readonly T[], shelves: readonly Shelf[]): T[][][] {
  const out = shelves.map(({ cells }) => Array.from({ length: cells }, (): T[] => []))
  const counts = shelves.map(() => 0)
  const open = shelves.map((_, i) => i).filter((i) => shelves[i]!.def.holds === kind && shelves[i]!.cells > 0)
  if (!open.length) return out
  for (const who of all) {
    if (who.kind !== kind) continue
    let at = -1
    for (const place of who.place ?? []) {
      at = open.find((i) => shelves[i]!.def.places?.includes(place)) ?? -1
      if (at >= 0) break
    }
    // someone from nowhere we know of: a case for anybody, else the one with the most room
    if (at < 0)
      at = open.find((i) => !shelves[i]!.def.places) ?? open.reduce((a, b) => (counts[b]! / shelves[b]!.cells < counts[a]! / shelves[a]!.cells ? b : a))
    out[at]![counts[at]! % shelves[at]!.cells]!.push(who)
    counts[at]!++
  }
  return out
}
