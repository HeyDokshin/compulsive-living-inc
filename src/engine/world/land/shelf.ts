/**
 * Small level shelves (pure): under what stands on the ground and is in the way (furniture, a sign, a lamp, a tree)
 * the land is drawn level, neither bent at its edge nor sloping with a hill. Beside it the land goes back to its own way.
 */
import { sampleHill, type HillField, type HillSlice } from './hills'
import { swellAt } from './swell'

/** Numbers per shelf: x0, z0, x1, z1 (what stands there covers), the height it stands at, how far the ground is drawn over that. */
export const SHELF_SIZE = 6
/** How far (blocks) from it the ground has gone back to its own way. */
export const SHELF_FADE = 0.5

/** The land this near (blocks) may ask about one: its fade, how far a shore is drawn off its cells, the slope beside a point. */
export const SHELF_REACH = 2

export const NO_SHELVES = new Float32Array(0)

export interface ShelfHit {
  /** How much of the ground's level here is the shelf's (0…1), and that level (over the blocks' tops). */
  w: number
  level: number
}

/** The shelves at (x, z): those of the ground at height `y`, or of any height. */
export function shelfAt(shelves: Float32Array, x: number, z: number, out: ShelfHit, y?: number): ShelfHit {
  let most = 0
  let sum = 0
  let level = 0
  for (let i = 0; i < shelves.length; i += SHELF_SIZE) {
    const dx = Math.max(shelves[i]! - x, 0, x - shelves[i + 2]!)
    if (dx >= SHELF_FADE) continue
    const dz = Math.max(shelves[i + 1]! - z, 0, z - shelves[i + 3]!)
    if (dz >= SHELF_FADE || (y !== undefined && shelves[i + 4] !== y)) continue
    const f = 1 - Math.hypot(dx, dz) / SHELF_FADE
    if (f <= 0) continue
    if (f > most) most = f
    // (side by side each keeps its own level but for a narrow slope between the two)
    const g = f * f * f * f
    sum += g
    level += g * shelves[i + 5]!
  }
  out.w = most
  out.level = sum > 0 ? level / sum : 0
  return out
}

export interface GroundLay {
  swell: number
  swellScale: number
  hills?: HillField | HillSlice | null
  shelves?: Float32Array | null
}

const hit: ShelfHit = { w: 0, level: 0 }

/** The ground's soft rise over its blocks at world (x, z): swells and small hills. */
export function riseAt(g: GroundLay, x: number, z: number): number {
  return (g.swell > 0 ? swellAt(x, z, g.swell, g.swellScale) : 0) + (g.hills ? sampleHill(g.hills, x, z) : 0)
}

/** The same with the shelves in it: how high the ground is drawn there, away from its edges. */
export function layAt(g: GroundLay, x: number, z: number): number {
  const s = shelfAt(g.shelves ?? NO_SHELVES, x, z, hit)
  return s.w >= 1 ? s.level : s.w > 0 ? riseAt(g, x, z) * (1 - s.w) + s.level * s.w : riseAt(g, x, z)
}

/** The shelves that say anything about the land from (x0, z0) to (x1, z1); none — nothing. */
export function shelvesNear(all: Float32Array, x0: number, z0: number, x1: number, z1: number): Float32Array | undefined {
  const out: number[] = []
  for (let i = 0; i < all.length; i += SHELF_SIZE)
    if (all[i]! < x1 + SHELF_REACH && all[i + 2]! > x0 - SHELF_REACH && all[i + 1]! < z1 + SHELF_REACH && all[i + 3]! > z0 - SHELF_REACH)
      for (let k = 0; k < SHELF_SIZE; k++) out.push(all[i + k]!)
  return out.length ? Float32Array.from(out) : undefined
}
