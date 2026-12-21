/** A chunk's padded volume as the land mesher reads it: which cells are ground, which are water. */
import { PIT_REACH, type LandInput } from './landParams'

export interface LandGrid {
  /** Cells across the padded volume, and in one layer of it. */
  PX: number
  LAYER: number
  /** Per block number: is it water, is it ground. */
  isLiquid: Uint8Array
  isSolid: Uint8Array
  /** Block at local coordinates (−pad … s + pad − 1); y −1 … sy. */
  at: (x: number, y: number, z: number) => number
  solid: (x: number, y: number, z: number) => boolean
  liquid: (x: number, y: number, z: number) => boolean
  /** Is the open cell shut in between ground on both sides, along one axis or the other (a dug hole, a row of them)? */
  shut: (x: number, y: number, z: number, dx: number, dz: number) => boolean
}

/** Read a chunk's volume once (per chunk meshed). */
export function landGrid(input: LandInput): LandGrid {
  const { vol, sx, sy, sz, pad, table } = input
  const PX = sx + 2 * pad
  const PZ = sz + 2 * pad
  const LAYER = PX * PZ
  /** Block at local coordinates (−pad … s + pad − 1); y −1 … sy. */
  const at = (x: number, y: number, z: number) => vol[x + pad + (z + pad) * PX + (y + 1) * LAYER]!
  const isLiquid = new Uint8Array(table.kind.length)
  const isSolid = new Uint8Array(table.kind.length)
  // invisible blocks (kind air in the table, e.g. room walls drawn by their owner) are not land
  for (let b = 1; b < table.kind.length; b++) {
    isLiquid[b] = table.liquid?.[b] === 1 ? 1 : 0
    isSolid[b] = !isLiquid[b] && table.kind[b] !== 0 ? 1 : 0
  }
  const solid = (x: number, y: number, z: number) => y >= -1 && y <= sy && isSolid[at(x, y, z)] === 1
  const liquid = (x: number, y: number, z: number) => y >= 0 && y < sy && isLiquid[at(x, y, z)] === 1

  /** Is the open cell shut in between ground on both sides, along one axis or the other (a dug hole, a row of them)? */
  const shut = (x: number, y: number, z: number, dx: number, dz: number): boolean => {
    for (let s = -1; s <= 1; s += 2) {
      let d = 1
      while (d <= PIT_REACH && !solid(x + dx * d * s, y, z + dz * d * s)) d++
      if (d > PIT_REACH) return false
    }
    return true
  }
  return { PX, LAYER, isLiquid, isSolid, at, solid, liquid, shut }
}
