/**
 * What water each column of the island holds, or would hold (pure): a byte a column, kept in the save. The blocks do not
 * tell a river from the sea, and the seed tells it only while the generator stays as it was when the island was made.
 */
import type { TerrainData } from './genConfig'
import { flood, pieces } from './genGrid'
import { waterKindAt, type WaterKind } from './gen'

/** The kinds by their numbers in the map (and in saves: added to, never reordered). */
export const KINDS: readonly WaterKind[] = ['sea', 'river', 'pond']
const SEA = 0
const RIVER = 1
const POND = 2

export interface WaterDepths {
  /** Blocks of water in a column. */
  depth: Uint8Array
  /** Where one stands in it: the top of the highest solid block. */
  stand: Uint8Array
  /** 1 where a bridge or a pier is on top (a bridge has no water of its own under it). */
  deck: Uint8Array
}

/** The map of an island as it was generated. */
export function generatedKinds(t: Pick<TerrainData, 'land' | 'river'>): Uint8Array {
  return Uint8Array.from(t.land, (_, i) => KINDS.indexOf(waterKindAt(t, i)))
}

/** In still water some cell has water all round it; a brook is never that wide. */
const middle = (wet: Uint8Array, i: number, sizeX: number): boolean => {
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (!wet[i + dx + dz * sizeX]) return false
  return true
}

/**
 * The map of an island from its blocks: of one saved before its water was. The sea is deeper than one block right from
 * the world's edge; rivers are one deep (two under a fall) and run into the sea, under bridges too. What is shut in is a
 * pond — or a river that got lost on its way, as some of 0.74…0.90 did: that one is a brook all along, or falls off a hill.
 */
export function kindsFromBlocks({ depth, stand, deck }: WaterDepths, sizeX: number, sizeZ: number): Uint8Array {
  const edge: number[] = []
  for (let x = 0; x < sizeX; x++) edge.push(x, x + (sizeZ - 1) * sizeX)
  for (let z = 0; z < sizeZ; z++) edge.push(z * sizeX, sizeX - 1 + z * sizeX)
  const wet = depth.map((d, i) => (d > 0 || deck[i] ? 1 : 0))
  const sea = flood(sizeX, sizeZ, edge, (i) => depth[i]! > 1)
  const joined = flood(sizeX, sizeZ, edge, (i) => wet[i] === 1)
  const { label, sizes } = pieces(wet, sizeX, sizeZ)
  const still = new Uint8Array(sizes.length)
  const brim = new Int16Array(sizes.length).fill(-1)
  const falls = new Uint8Array(sizes.length)
  for (let i = 0; i < wet.length; i++) {
    const l = label[i]!
    if (l < 0 || deck[i]) continue
    // (its surface tells, not its bed: that may have been dug)
    const top = stand[i]! + depth[i]!
    if (brim[l] === -1) brim[l] = top
    else if (brim[l] !== top) falls[l] = 1
    if (middle(wet, i, sizeX)) still[l] = 1
  }
  return Uint8Array.from(depth, (_, i) => (sea[i] ? SEA : joined[i] || (label[i]! >= 0 && (falls[label[i]!] || !still[label[i]!])) ? RIVER : POND))
}
