/**
 * How the island's ground is drawn over its blocks: soft swells, the smooth small hills (the field the land mesher bends
 * the ground by, rebuilt when what flattens it changes), the edges bent down, and the level shelves under what stands about.
 */
import type { EngineConfig } from '../engineConfig'
import type { Entity } from '../types'
import { buildHillField, HILL_SLICE_PAD, type HillField, type HillPad } from '../world/land/hills'
import { LandEdge } from '../world/land/edge'
import type { LandParams } from '../world/land/landParams'
import { layAt, NO_SHELVES, riseAt, SHELF_REACH, shelvesNear, type GroundLay } from '../world/land/shelf'
import type { BlockAtlas } from './BlockAtlas'
import type { ChunkRenderer } from './ChunkRenderer'
import { FlatCells } from './FlatCells'

/** The ground under buildings stays level: the footprints (in whole cells) of what is bigger than a cell and on the island. */
export function blockerPads(blockers: Iterable<Entity>, sizeX: number, sizeZ: number): HillPad[] {
  const pads: HillPad[] = []
  for (const e of blockers) {
    const b = e.blocker
    const t = e.transform
    if (!b || !t) continue
    const w = b.w ?? 1
    const d = b.d ?? 1
    if (w * d <= 1) continue
    const x0 = Math.floor(t.x - w / 2 + 0.001)
    const z0 = Math.floor(t.z - d / 2 + 0.001)
    const x1 = x0 + w
    const z1 = z0 + d
    if (x1 <= 0 || z1 <= 0 || x0 >= sizeX || z0 >= sizeZ) continue
    pads.push({ x0, z0, x1, z1 })
  }
  return pads
}

/** A thing round in its cell stands on a shelf this much wider than what one walks round (blocks). */
const ROUND_SHELF = 0.15

/** What of the ground (x0, z0, x1, z1) a thing in the way covers, written into `out` from `at` on. */
function shelfUnder(e: Entity, out: Float32Array, at: number): void {
  const t = e.transform!
  const b = e.blocker!
  const w = b.w ?? 1
  const d = b.d ?? 1
  const half = b.round && w * d <= 1 ? Math.min(0.5, b.round + ROUND_SHELF) : 0
  // (one that lies where it lies, not cell by cell, and one round in its cell go by their own middle)
  const x0 = half ? t.x - half : b.loose ? t.x - w / 2 : Math.floor(t.x - w / 2 + 0.001)
  const z0 = half ? t.z - half : b.loose ? t.z - d / 2 : Math.floor(t.z - d / 2 + 0.001)
  out[at] = x0
  out[at + 1] = z0
  out[at + 2] = x0 + (half ? half * 2 : w)
  out[at + 3] = z0 + (half ? half * 2 : d)
}

export class IslandHills {
  field: HillField | null = null
  private fieldDirty = true
  /** Something came, went or was moved: where the ground has to be drawn anew for it (x0, z0, x1, z1 …). */
  private readonly moved: number[] = []
  /** The shelf each thing has now. */
  private readonly shelfOf = new WeakMap<Entity, Float32Array>()
  private readonly edge: LandEdge
  /** Goes up when the hills come to lie differently (not for a shelf: that is only round the thing itself). */
  version = 0

  constructor(
    private island: ChunkRenderer,
    private atlas: BlockAtlas,
    private blockers: Iterable<Entity>,
  ) {
    this.edge = new LandEdge(island.world, () => atlas.table)
  }

  /** Out of date: the field (world regenerated, water edited, building moved — set it), or what stands about. */
  get dirty(): boolean {
    return this.fieldDirty || this.moved.length > 0
  }
  set dirty(v: boolean) {
    this.fieldDirty = v
  }

  /** Island cells (x + z · sizeX) whose surface plugins draw themselves (`render.ground.flatten`). */
  private readonly flat = new FlatCells(() => this.island.world.sizeX)
  /** This plugin's cells from now on, stood on so far `over` the blocks' tops: the ground is drawn anew where they came or went. */
  flatten(id: string, cells: ReadonlySet<number> | null, over: number): void {
    const changed: number[] = []
    this.flat.set(id, cells, over, changed)
    if (!changed.length) return
    const { sizeX } = this.island.world
    for (const c of changed) this.moved.push(c % sizeX, (c / sizeX) | 0, (c % sizeX) + 1, ((c / sizeX) | 0) + 1)
    this.fieldDirty = true
  }
  isFlat(x: number, z: number): boolean {
    return this.flat.has(x, z)
  }
  /** How far over the blocks' tops the boards laid over the ground lift what stands at world (x, z) (0: none there), and one who walks (`walks`) beside them on the way up too. */
  rise(x: number, z: number, walks: boolean): number {
    return this.flat.rise(x, z, walks ? this.sameTop : null)
  }
  private readonly sameTop = (ax: number, az: number, bx: number, bz: number): boolean => this.edge.topAt(ax, az) === this.edge.topAt(bx, bz)
  /** What is in the way came, went or was moved: on the island it levels the ground under it (a building the hills round it too). */
  blockerChanged(e: Entity): void {
    const t = e.transform
    const b = e.blocker
    if (!t || !b) return
    const old = this.shelfOf.get(e)
    if (old) this.moved.push(old[0]!, old[1]!, old[2]!, old[3]!)
    const iw = this.island.world
    if (t.x < 0 || t.z < 0 || t.x >= iw.sizeX || t.z >= iw.sizeZ) return
    const now = old ?? new Float32Array(4)
    shelfUnder(e, now, 0)
    this.shelfOf.set(e, now)
    this.moved.push(now[0]!, now[1]!, now[2]!, now[3]!)
    if ((b.w ?? 1) * (b.d ?? 1) > 1) this.fieldDirty = true
  }

  private readonly lay: GroundLay = { swell: 0, swellScale: 0, hills: null, shelves: null }
  private laid(round: LandParams, shelves: Float32Array): GroundLay {
    const { lay } = this
    lay.swell = round.swell ?? 0
    lay.swellScale = round.swellScale ?? 0
    lay.hills = this.field
    lay.shelves = shelves
    return lay
  }

  /** How high the ground is drawn over the blocks' tops at world (x, z), to one who stands at height `y` (without it: on the column's own top). */
  lift(x: number, z: number, y?: number): number {
    const { round, shelves, world } = this.island
    if (!round) return 0
    const cx = Math.floor(x / 16)
    const cz = Math.floor(z / 16)
    const near = (world.chunkAt(cx, cz) && shelves[world.chunkIndex(cx, cz)]) || NO_SHELVES
    return layAt(this.laid(round, near), x, z) + this.edge.bend(round, near, x, z, y)
  }

  /** The shelves under what stands on the island now; the chunks round what moved are drawn anew. */
  private level(markChunks: boolean): void {
    const { island, moved } = this
    const { world, round } = island
    const out: number[] = []
    if (round) {
      const lay = this.laid(round, NO_SHELVES)
      const rect = new Float32Array(4)
      for (const e of this.blockers) {
        const t = e.transform
        if (!t || !e.blocker || t.x < 0 || t.z < 0 || t.x >= world.sizeX || t.z >= world.sizeZ || this.isFlat(t.x, t.z)) continue
        const y = Math.round(t.y)
        if (this.edge.topAt(Math.floor(t.x), Math.floor(t.z)) !== y) continue
        shelfUnder(e, rect, 0)
        out.push(rect[0]!, rect[1]!, rect[2]!, rect[3]!, y, riseAt(lay, t.x, t.z))
      }
      this.flat.boards(
        (x, z) => this.edge.topAt(x, z),
        (x0, z0, x1, z1, top) => void out.push(x0, z0, x1, z1, top, 0),
      )
    }
    const all = Float32Array.from(out)
    island.shelves = world.chunks.map(({ cx, cz }) => shelvesNear(all, cx * 16, cz * 16, cx * 16 + 16, cz * 16 + 16))
    if (markChunks)
      for (let i = 0; i < moved.length; i += 4)
        for (let cz = Math.floor((moved[i + 1]! - SHELF_REACH) / 16); cz <= Math.floor((moved[i + 3]! + SHELF_REACH) / 16); cz++)
          for (let cx = Math.floor((moved[i]! - SHELF_REACH) / 16); cx <= Math.floor((moved[i + 2]! + SHELF_REACH) / 16); cx++)
            if (world.chunkAt(cx, cz)) world.dirty.add(world.chunkIndex(cx, cz))
    moved.length = 0
  }
  /** Rebuild the field from current world water, building pads, and flat cells. */
  sync(markChunks: boolean, terrain: EngineConfig['render']['terrain'], seed: number, isDeck: (blockId: string) => boolean): void {
    if (this.fieldDirty) this.syncField(markChunks, terrain, seed, isDeck)
    this.level(markChunks)
  }

  private syncField(markChunks: boolean, terrain: EngineConfig['render']['terrain'], seed: number, isDeck: (blockId: string) => boolean): void {
    this.fieldDirty = false
    const tr = terrain
    const world = this.island.world
    if (!this.island.round || tr.hills <= 0 || world.sizeX <= 0 || world.sizeZ <= 0) {
      if (this.field !== null) {
        this.field = this.island.hills = null
        this.version++
        if (markChunks) this.island.remeshAll()
      }
      return
    }
    const { sizeX, sizeZ, height } = world
    const pads = blockerPads(this.blockers, sizeX, sizeZ)
    for (const idx of this.flat.cells()) {
      const cx = idx % sizeX
      const cz = (idx / sizeX) | 0
      pads.push({ x0: cx, z0: cz, x1: cx + 1, z1: cz + 1, margin: 1.0, apron: 2.2 })
    }
    const liquid = this.atlas.table.liquid
    const deckCache = new Map<number, boolean>()
    const isDeckNum = (num: number): boolean => {
      let ok = deckCache.get(num)
      if (ok === undefined) {
        ok = isDeck(world.palette.id(num))
        deckCache.set(num, ok)
      }
      return ok
    }
    // what lies on top of each column, looked up once: its water, and the planks laid to walk on
    const wet = new Uint8Array(sizeX * sizeZ)
    for (let z = 0; z < sizeZ; z++) {
      for (let x = 0; x < sizeX; x++) {
        let num = 0
        for (let y = height - 1; y >= 0 && !num; y--) num = world.get(x, y, z)
        if (!num) wet[x + z * sizeX] = 1
        else if (liquid !== undefined && num < liquid.length && liquid[num] === 1) wet[x + z * sizeX] = 1
        else if (isDeckNum(num) && !this.flat.has(x, z)) pads.push({ x0: x, z0: z, x1: x + 1, z1: z + 1, margin: 1.0, apron: 2.2 })
      }
    }
    const isWater = (x: number, z: number): boolean => wet[x + z * sizeX] === 1
    const prev = this.field
    const next = buildHillField({
      sizeX,
      sizeZ,
      isWater,
      pads,
      params: { height: tr.hills, scale: tr.hillScale, coverage: tr.hillCoverage, seed },
    })
    this.field = this.island.hills = next
    if (!prev || prev.heights.length !== next.heights.length || next.heights.some((h, i) => h !== prev.heights[i])) this.version++
    if (!markChunks) return
    if (!prev || prev.sizeX !== next.sizeX || prev.sizeZ !== next.sizeZ) {
      this.island.remeshAll()
      return
    }
    const FW = sizeX + 1
    for (let cz = 0; cz < world.chunksZ; cz++) {
      for (let cx = 0; cx < world.chunksX; cx++) {
        const minX = Math.max(0, cx * 16 - HILL_SLICE_PAD)
        const maxX = Math.min(sizeX, (cx + 1) * 16 + HILL_SLICE_PAD)
        const minZ = Math.max(0, cz * 16 - HILL_SLICE_PAD)
        const maxZ = Math.min(sizeZ, (cz + 1) * 16 + HILL_SLICE_PAD)
        let changed = false
        for (let vz = minZ; vz <= maxZ && !changed; vz++) {
          const row = vz * FW
          for (let vx = minX; vx <= maxX; vx++) {
            const i = row + vx
            if (Math.abs(prev.heights[i]! - next.heights[i]!) > 1e-4) {
              changed = true
              break
            }
          }
        }
        if (changed) world.dirty.add(world.chunkIndex(cx, cz))
      }
    }
  }
}
