/** The island as the meadow sees it: what tops each column, how high it stands, what was taken there. Pure (`ground.ts` reads it). */

/** What tops each column. */
export const enum Top {
  None = 0,
  Lawn = 1,
  Sand = 2,
  Water = 3,
  /** Natural rock. */
  Bare = 4,
}

/** What water a column holds. */
export const enum Water {
  None = 0,
  Sea = 1,
  River = 2,
  Pond = 3,
}

export interface MeadowGround {
  sizeX: number
  sizeZ: number
  /** Per column (x + z·sizeX): Y where things stand (above the highest solid block). */
  land: Int16Array
  /** Per column: what tops it (`Top`). For water, `land` is the bed's top and `surface` the water's. */
  top: Uint8Array
  /** Per column: how high its water is drawn, a little under the top of the block (0 when dry), and what water it is (`Water`). */
  surface: Float32Array
  water: Uint8Array
  /** Per column: above 0 nothing may grow. 1: something stands there (bushes come up beside it); 2: it is only kept clear. */
  blocked?: Uint8Array
  /** Per column: what was taken from there (`Took` flags): it doesn't grow back. */
  took?: Uint8Array
  /** Per column: how far pulled-up grass has grown back (0 = bare … 255 = all of it). */
  grown?: Uint8Array
  /** Per column: 1 where a bush was planted. */
  planted?: Uint8Array
  /** Per column: 1 where the lawn ends (`lawnEdges`), as it was when last looked at; worked out on the spot if left out. */
  edges?: Uint8Array
  /** Per column: how worn the ground is (0…255, trails): the grass thins out and stops; gravel shows. */
  worn?: Uint8Array
  /** Per column: which of the island's places it is in (`places.ts`; 0: none). */
  place?: Uint8Array
  /** Is there a rock within `r` of a place, between two heights? Nothing grows through one. */
  rock?: (x: number, z: number, r: number, low: number, high: number) => boolean
}

/** Cells from (x0, z0) up to, not with, (x1, z1). */
export interface Area {
  x0: number
  z0: number
  x1: number
  z1: number
}

/** Is there a lawn or a beach within so many cells? */
export function nearLand(g: MeadowGround, x: number, z: number, reach: number): boolean {
  for (let j = Math.max(0, z - reach); j <= Math.min(g.sizeZ - 1, z + reach); j++)
    for (let i = Math.max(0, x - reach); i <= Math.min(g.sizeX - 1, x + reach); i++) {
      const t = g.top[i + j * g.sizeX]
      if (t === Top.Lawn || t === Top.Sand) return true
    }
  return false
}
