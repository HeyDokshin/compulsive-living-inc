/** What can be taken out of a cell of the meadow. */
export const Took = { Grass: 1, Stone: 2, Bush: 4, Bloom: 8, All: 15 } as const

/** One thing that grows or lies there: kinds are drawn one mesh each. */
export const enum Kind {
  Tuft = 0,
  Clover = 1,
  Pebble = 2,
  Shell = 3,
  Reed = 4,
  Lily = 5,
  Bush = 6,
  Bloom = 7,
  /** A whole cell of short grass (`size` is its height: the mesh covers the cell). */
  Turf = 8,
  /** Tall grass with seed heads. */
  Plume = 9,
  // …and what grows only in some places (`wild.ts`)
  Fern = 10,
  Mushroom = 11,
  Iris = 12,
  /** Beach grass. */
  Marram = 13,
  Moss = 14,
}
export const KINDS = 15
