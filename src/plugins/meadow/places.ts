/**
 * The meadow by the places of a new island (`terrain:zones`): how much more or less of everything grows in a wood than on
 * the green, which flowers and bushes, what grows only there (`wild.ts`), and what is about its landmarks. An island
 * from before there were zones has none of it, and its meadow is what it was. Pure.
 */

/** What a place makes of the meadow: shares of the usual (1: as anywhere), and chances per cell of what grows only here and there. */
export interface PlaceRules {
  tufts: number
  tall: number
  turf: number
  clover: number
  pebbles: number
  plumes: number
  bushes: number
  reeds: number
  /** The share of the lawn wildflowers cover, and flowers per cell there against the usual. */
  blooms: number
  bloomPer: number
  /** Ferns and mushrooms (more of them by trees and at the foot of walls), irises by the water, cushions of moss, beach grass. */
  fern: number
  mushrooms: number
  iris: number
  moss: number
  marram: number
  /** Looks of the wildflowers (numbers of `blooms.models`) and of the bushes (of `bushes.models`); none: any. */
  flowers: readonly number[]
  shrubs: readonly number[]
}

/** The ground about a landmark: up to `r` from it so much more of what grows only here and there; `ring`: mushrooms stand in a ring this far from the middle. */
export interface Spot {
  x: number
  z: number
  r: number
  fern: number
  iris: number
  moss: number
  ring: number
}

/** A place, and where there is none: the meadow of an older island. */
export const ANYWHERE: PlaceRules = {
  tufts: 1,
  tall: 1,
  turf: 1,
  clover: 1,
  pebbles: 1,
  plumes: 1,
  bushes: 1,
  reeds: 1,
  blooms: -1,
  bloomPer: 1,
  fern: 0,
  mushrooms: 0,
  iris: 0,
  moss: 0,
  marram: 0,
  flowers: [],
  shrubs: [],
}

export interface Pieces {
  /** Per column: which place it is in (0: none). */
  of: Uint8Array
  /** The kind of each place, by its number (the first is none). */
  kinds: string[]
}

/** The places of an island: columns of one zone that hang together are one. Null: it has no zones. */
export function piecesOf(sizeX: number, sizeZ: number, zoneAt: (x: number, z: number) => string | null): Pieces | null {
  const of = new Uint8Array(sizeX * sizeZ)
  const kinds = ['']
  const zones: Array<string | null> = Array.from(of, (_, i) => zoneAt(i % sizeX, Math.floor(i / sizeX)))
  const queue: number[] = []
  for (let from = 0; from < of.length; from++) {
    const zone = zones[from]
    if (!zone || of[from]) continue
    // (more places than a byte counts: the last ones are one)
    const n = Math.min(255, kinds.length)
    kinds[n] = zone
    queue.length = 0
    queue.push(from)
    of[from] = n
    for (let head = 0; head < queue.length; head++) {
      const i = queue[head]!
      const x = i % sizeX
      for (const j of [x > 0 ? i - 1 : -1, x < sizeX - 1 ? i + 1 : -1, i - sizeX, i + sizeX])
        if (j >= 0 && j < of.length && !of[j] && zones[j] === zone) {
          of[j] = n
          queue.push(j)
        }
    }
  }
  return kinds.length > 1 ? { of, kinds } : null
}
