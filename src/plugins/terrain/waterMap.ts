/**
 * What water each column of the island holds, or would hold (pure): a byte a column, kept in the save. The blocks do not
 * tell a river from the sea, and the seed tells it only while the generator stays as it was when the island was made.
 */
import type { TerrainData } from './genConfig'
import { flood } from './genGrid'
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

/**
 * Were these rivers and ponds generated on this island: is the ground of at least `share` of them at their bed (dry or
 * not: small ponds could run dry before 0.82), or under a deck? `beds`: the heights the generator gave the columns.
 */
export function sameIsland(t: Pick<TerrainData, 'river'>, beds: ArrayLike<number>, { stand, deck }: WaterDepths, share: number): boolean {
  let carved = 0
  let same = 0
  for (let i = 0; i < stand.length; i++) {
    if (!t.river[i]) continue
    carved++
    if (stand[i] === beds[i] || deck[i]) same++
  }
  return same >= carved * share
}

/**
 * The map of an island of an older generator, from its blocks. Its sea is deeper than one block right from the world's
 * edge; its rivers are one deep (two under a fall) and run into the sea, under bridges too; what is shut in is a pond.
 * Not for islands of today's generator: their rivers may end in the land.
 */
export function kindsFromBlocks({ depth, deck }: WaterDepths, sizeX: number, sizeZ: number): Uint8Array {
  const edge: number[] = []
  for (let x = 0; x < sizeX; x++) edge.push(x, x + (sizeZ - 1) * sizeX)
  for (let z = 0; z < sizeZ; z++) edge.push(z * sizeX, sizeX - 1 + z * sizeX)
  const sea = flood(sizeX, sizeZ, edge, (i) => depth[i]! > 1)
  const joined = flood(sizeX, sizeZ, edge, (i) => depth[i]! > 0 || deck[i] === 1)
  return Uint8Array.from(depth, (_, i) => (sea[i] ? SEA : joined[i] ? RIVER : POND))
}
