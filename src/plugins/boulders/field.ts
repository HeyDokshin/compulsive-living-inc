/**
 * The island's rocks, kept by pieces of the island: when some columns change only the rocks near them are placed
 * again, and one learns which pieces look different. The same rocks come out as if all were placed anew. Pure.
 */
import { placeCell } from './place'
import { PER_CELL, REACH, type Ground, type Lay, type RockSite } from './sites'

/** Columns from (x0, z0) up to, not including, (x1, z1). */
export interface Rect {
  x0: number
  z0: number
  x1: number
  z1: number
}

export class BoulderField {
  /** The rocks of each piece (`pieceOf`), in their order; none — no piece. */
  readonly pieces = new Map<number, RockSite[]>()

  constructor(
    readonly ground: Ground,
    private readonly lay: Lay,
    /** Side of a piece (blocks). */
    private readonly region: number,
  ) {
    this.place({ x0: 0, z0: 0, x1: ground.sizeX, z1: ground.sizeZ })
  }

  get count(): number {
    let n = 0
    for (const rocks of this.pieces.values()) n += rocks.length
    return n
  }

  /** Every rock, piece by piece. */
  *rocks(): IterableIterator<RockSite> {
    for (const rocks of this.pieces.values()) yield* rocks
  }

  /** The columns of `at` have changed (`ground` says how already): the pieces with rocks that came, went or stand by the change. */
  change(at: Rect): Set<number> {
    const { sizeX, sizeZ } = this.ground
    return this.place({
      x0: Math.max(0, at.x0 - REACH),
      z0: Math.max(0, at.z0 - REACH),
      x1: Math.min(sizeX, at.x1 + REACH),
      z1: Math.min(sizeZ, at.z1 + REACH),
    })
  }

  private pieceOf(x: number, z: number): number {
    return Math.floor(x / this.region) + Math.floor(z / this.region) * 4096
  }

  /** Decide the cells of `r` anew. */
  private place(r: Rect): Set<number> {
    const { sizeX } = this.ground
    const touched = new Set<number>()
    const fresh = new Map<number, RockSite[]>()
    const row: RockSite[] = []
    for (let z = r.z0; z < r.z1; z++)
      for (let x = r.x0; x < r.x1; x++) {
        row.length = 0
        placeCell(this.ground, this.lay, x, z, row)
        if (!row.length) continue
        const key = this.pieceOf(x, z)
        const list = fresh.get(key)
        if (list) list.push(...row)
        else fresh.set(key, [...row])
      }
    const inside = (rock: RockSite): boolean => {
      const cell = Math.floor(rock.id / PER_CELL)
      const x = cell % sizeX
      const z = (cell - x) / sizeX
      return x >= r.x0 && x < r.x1 && z >= r.z0 && z < r.z1
    }
    for (let pz = Math.floor(r.z0 / this.region); pz * this.region < r.z1; pz++)
      for (let px = Math.floor(r.x0 / this.region); px * this.region < r.x1; px++) {
        const key = px + pz * 4096
        const old = this.pieces.get(key) ?? []
        const kept = old.filter((rock) => !inside(rock))
        const now = fresh.get(key) ?? []
        if (kept.length === old.length && !now.length) continue
        touched.add(key)
        const all = [...kept, ...now].sort((a, b) => a.id - b.id)
        if (all.length) this.pieces.set(key, all)
        else this.pieces.delete(key)
      }
    return touched
  }
}
