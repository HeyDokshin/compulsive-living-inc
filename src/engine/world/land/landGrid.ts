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

/** Cells this near (blocks) are asked what ground runs on under boards; further in lies the block below them. */
const UNDER = 2

/** The volume with what lies under boards in their place: the ground of the nearest cell in their layer that is not one of theirs, or the water they stand over. */
function underBoards({ vol, table }: LandInput, PX: number, PZ: number): Uint16Array {
  const { decking, kind, liquid } = table
  if (!decking) return vol
  const LAYER = PX * PZ
  let out: Uint16Array | null = null
  for (let i = LAYER; i < vol.length; i++) {
    if (decking[vol[i]!] !== 1) continue
    out ??= vol.slice()
    const n = i % LAYER
    const x = n % PX
    const z = (n - x) / PX
    const below = vol[i - LAYER]!
    if (liquid?.[below] === 1) {
      out[i] = below
      continue
    }
    let ground = decking[below] === 1 ? 0 : below
    let near = UNDER * UNDER + 1
    for (let dz = -UNDER; dz <= UNDER; dz++)
      for (let dx = -UNDER; dx <= UNDER; dx++) {
        const d = dx * dx + dz * dz
        if (d >= near || x + dx < 0 || z + dz < 0 || x + dx >= PX || z + dz >= PZ) continue
        const b = vol[i + dx + dz * PX]!
        if (!b || decking[b] === 1 || kind[b] === 0 || liquid?.[b] === 1) continue
        near = d
        ground = b
      }
    if (ground) out[i] = ground
  }
  return out ?? vol
}

/** Read a chunk's volume once (per chunk meshed). */
export function landGrid(input: LandInput): LandGrid {
  const { sx, sy, sz, pad, table } = input
  const PX = sx + 2 * pad
  const PZ = sz + 2 * pad
  const LAYER = PX * PZ
  const vol = underBoards(input, PX, PZ)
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
