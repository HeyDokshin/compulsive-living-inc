/**
 * How far the drawn ground is bent down at the edges of the land — a terrace's lip, a shore — for what stands on it.
 * By the rules the mesher draws them by (`bank.ts`), read off the world's own blocks. Pure: no three.js.
 */
import type { BlockTable } from '../mesher/mesher'
import { CHUNK_SIZE, type VoxelWorld } from '../VoxelWorld'
import { bankBend, bankRunAt, shoreSoftAt, type BankRun, type LandCells, type ShoreSoft } from './bank'
import { cornerMask, edgeAt, type Edge } from './contour'
import { SHORE_SAY, type LandParams } from './landParams'
import { shelfAt, type ShelfHit } from './shelf'

/** Going back from the drawn place to the one on the cells it was drawn off. */
const BACK = 4
/** Off the edge of ground higher than the column (blocks): this far off nothing of its bend is left. */
const OFF = 0.3
const UNKNOWN = -1
/** What is round a column (`near`): only level ground, an edge, a shore. */
const LEVEL = 1
const EDGE = 2
const SHORE = 3

export class LandEdge {
  private revision = -1
  /** The chunks as they were read, and the version of each. */
  private chunks: VoxelWorld['chunks'] | null = null
  private versions = new Float64Array(0)
  private tops = new Int16Array(0)
  /** Per column: is the topmost of it water (−1 — not asked yet)? */
  private seas = new Int8Array(0)
  private near = new Uint8Array(0)
  private table: BlockTable | null = null
  private readonly run: BankRun = { top: 0, bottom: 0, shore: 0, pit: 0 }
  private readonly soft: ShoreSoft = { nx: 0, nz: 0, dx: 0, dz: 0 }
  private readonly edge: Edge = { d: 0, nx: 0, nz: 0 }
  private readonly hit: ShelfHit = { w: 0, level: 0 }

  constructor(
    private readonly world: VoxelWorld,
    private readonly tableNow: () => BlockTable,
  ) {}

  /** The bend (≤ 0) at world (x, z) of the ground one stands on at height `y` (between two levels: a share of both); without it, of the column's own top. */
  bend(p: LandParams, shelves: Float32Array, x: number, z: number, y?: number): number {
    this.renew()
    const cx = Math.floor(x)
    const cz = Math.floor(z)
    if (cx < 0 || cz < 0 || cx >= this.world.sizeX || cz >= this.world.sizeZ) return 0
    const near = this.nearOf(cx, cz)
    if (near === LEVEL) return 0
    const own = this.top(cx, cz)
    // where it lies on the cells
    let qx = x
    let qz = z
    const warp = p.shoreWarp ?? 0
    if (near === SHORE && warp > 0)
      for (let i = 0; i < BACK; i++) {
        shoreSoftAt(this.sea, qx, qz, 0, 0, warp, this.soft)
        const firm = 1 - shelfAt(shelves, qx, qz, this.hit).w
        const nx = x - this.soft.dx * firm
        const nz = z - this.soft.dz * firm
        const moved = Math.abs(nx - qx) + Math.abs(nz - qz)
        qx = nx
        qz = nz
        if (moved < 0.005) break
      }
    if (y === undefined) return this.levelBend(p, shelves, qx, qz, own, own)
    const low = Math.floor(y + 0.01)
    const part = y - low
    const a = this.levelBend(p, shelves, qx, qz, low, own)
    return part < 0.02 ? a : a + (this.levelBend(p, shelves, qx, qz, low + 1, own) - a) * part
  }

  /** The bend of the ground whose top is at `level`; nothing that high here: the column's own. */
  private levelBend(p: LandParams, shelves: Float32Array, x: number, z: number, level: number, own: number): number {
    const i = Math.floor(x + 0.5)
    const j = Math.floor(z + 0.5)
    const y = level - 1
    this.layer = y
    const m = cornerMask(this.inLayer, i, j)
    if (m === 15) return 0
    if (m === 0) return level > own ? this.levelBend(p, shelves, x, z, own, own) : 0
    const { d } = edgeAt(m, x - i, z - j, this.edge)
    const { shore } = bankRunAt(this.cells, this.world.height, y, x, z, this.run)
    let down = bankBend(p, Math.max(0, d), shore)
    if (d < 0) {
      // a shore's bed goes on down; off higher ground one is on one's own
      if (own < level) down *= Math.max(0, 1 + d / OFF)
      else if (p.shoreLean > 0) down += Math.max(0, -d / p.shoreLean - p.shoreDrop) * shore
    }
    return down === 0 ? 0 : -down * (1 - shelfAt(shelves, x, z, this.hit, level).w)
  }

  /** Forget what was read of the chunks that have changed since, and of the columns that look at them. */
  private renew(): void {
    const { world } = this
    const table = this.tableNow()
    if (this.revision === world.revision && this.table === table) return
    this.revision = world.revision
    const all = this.table !== table || this.chunks !== world.chunks
    this.table = table
    const { chunks, sizeX, sizeZ } = world
    if (all) {
      const n = sizeX * sizeZ
      this.tops = new Int16Array(n).fill(UNKNOWN)
      this.seas = new Int8Array(n).fill(UNKNOWN)
      this.near = new Uint8Array(n)
      this.versions = new Float64Array(chunks.length)
      this.chunks = chunks
    }
    for (let i = 0; i < chunks.length; i++) {
      const { cx, cz, version } = chunks[i]!
      if (!all && this.versions[i] !== version) {
        const from = Math.max(0, cx * CHUNK_SIZE - SHORE_SAY)
        const to = Math.min(sizeX, (cx + 1) * CHUNK_SIZE + SHORE_SAY)
        for (let z = Math.max(0, cz * CHUNK_SIZE - SHORE_SAY); z < Math.min(sizeZ, (cz + 1) * CHUNK_SIZE + SHORE_SAY); z++) {
          this.tops.fill(UNKNOWN, from + z * sizeX, to + z * sizeX)
          this.seas.fill(UNKNOWN, from + z * sizeX, to + z * sizeX)
          this.near.fill(0, from + z * sizeX, to + z * sizeX)
        }
      }
      this.versions[i] = version
    }
  }

  /** (beyond the island its outermost cells go on, as they are drawn) */
  private index(x: number, z: number): number {
    const { sizeX, sizeZ } = this.world
    return Math.min(sizeX - 1, Math.max(0, x)) + Math.min(sizeZ - 1, Math.max(0, z)) * sizeX
  }

  private block(x: number, y: number, z: number): number {
    const { sizeX, sizeZ } = this.world
    return this.world.get(Math.min(sizeX - 1, Math.max(0, x)), y, Math.min(sizeZ - 1, Math.max(0, z)))
  }

  private readonly cells: LandCells = {
    solid: (x, y, z) => {
      const b = this.block(x, y, z)
      return b !== 0 && this.table!.kind[b] !== 0 && this.table!.liquid?.[b] !== 1
    },
    liquid: (x, y, z) => this.table!.liquid?.[this.block(x, y, z)] === 1,
  }

  private layer = 0
  private readonly inLayer = (x: number, z: number): boolean => this.cells.solid(x, this.layer, z)

  /** Y over the highest ground of a column of the island. */
  topAt(x: number, z: number): number {
    this.renew()
    return this.top(x, z)
  }

  private top(x: number, z: number): number {
    const i = this.index(x, z)
    if (this.tops[i] !== UNKNOWN) return this.tops[i]!
    let y = this.world.height
    while (y > 0 && !this.cells.solid(x, y - 1, z)) y--
    return (this.tops[i] = y)
  }

  private readonly sea = (x: number, z: number): number => {
    const i = this.index(x, z)
    if (this.seas[i] !== UNKNOWN) return this.seas[i]!
    let y = this.world.height - 1
    while (y >= 0 && !this.cells.liquid(x, y, z)) y--
    return (this.seas[i] = y >= 0 ? 1 : 0)
  }

  private nearOf(x: number, z: number): number {
    const i = this.index(x, z)
    if (this.near[i]) return this.near[i]!
    const own = this.top(x, z)
    let what = LEVEL
    let water = 0
    for (let dz = -SHORE_SAY; dz <= SHORE_SAY; dz++)
      for (let dx = -SHORE_SAY; dx <= SHORE_SAY; dx++) {
        water |= this.sea(x + dx, z + dz) ? 2 : 1
        if (dx >= -1 && dx <= 1 && dz >= -1 && dz <= 1 && this.top(x + dx, z + dz) !== own) what = EDGE
      }
    return (this.near[i] = water === 3 ? SHORE : what)
  }
}
