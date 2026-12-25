/** The island's smooth small hills: the field the land mesher bends the ground by, rebuilt when what flattens it changes. */
import type { EngineConfig } from '../engineConfig'
import type { Entity } from '../types'
import { buildHillField, HILL_SLICE_PAD, sampleHill, type HillField, type HillPad } from '../world/land/hills'
import type { BlockAtlas } from './BlockAtlas'
import type { ChunkRenderer } from './ChunkRenderer'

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

export class IslandHills {
  field: HillField | null = null
  /** The field is out of date (world regenerated, water edited, building moved). */
  dirty = true
  /** Goes up when they come to lie differently. */
  version = 0

  constructor(
    private island: ChunkRenderer,
    private atlas: BlockAtlas,
    private blockers: Iterable<Entity>,
  ) {}

  /** Island cells (x + z · sizeX) whose surface a plugin draws itself (`render.setFlat`). */
  private _flat: ReadonlySet<number> | null = null
  get flat(): ReadonlySet<number> | null {
    return this._flat
  }
  set flat(cells: ReadonlySet<number> | null) {
    if (this._flat === cells) return
    this._flat = cells
    this.dirty = true
  }
  isFlat(x: number, z: number): boolean {
    return this._flat !== null && this._flat.has(Math.floor(x) + Math.floor(z) * this.island.world.sizeX)
  }
  /** A building came or went: on the island, and bigger than a cell, it levels the ground under it. */
  blockerChanged(e: Entity): void {
    const t = e.transform
    const b = e.blocker
    if (!t || !b || (b.w ?? 1) * (b.d ?? 1) <= 1) return
    const iw = this.island.world
    if (t.x >= 0 && t.z >= 0 && t.x < iw.sizeX && t.z < iw.sizeZ) this.dirty = true
  }
  /** How high the hills lift the ground at world (x, z). */
  lift(x: number, z: number): number {
    return this.field ? sampleHill(this.field, x, z) : 0
  }
  /** Rebuild the field from current world water, building pads, and flat cells. */
  sync(markChunks: boolean, terrain: EngineConfig['render']['terrain'], seed: number, isDeck: (blockId: string) => boolean): void {
    this.dirty = false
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
    if (this._flat) {
      for (const idx of this._flat) {
        const cx = idx % sizeX
        const cz = (idx / sizeX) | 0
        pads.push({ x0: cx, z0: cz, x1: cx + 1, z1: cz + 1, margin: 1.0, apron: 2.2 })
      }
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
    for (let z = 0; z < sizeZ; z++) {
      for (let x = 0; x < sizeX; x++) {
        if (this._flat?.has(x + z * sizeX)) continue
        for (let y = height - 1; y >= 0; y--) {
          const num = world.get(x, y, z)
          if (!num) continue
          if (liquid !== undefined && num < liquid.length && liquid[num] === 1) break
          if (isDeckNum(num)) pads.push({ x0: x, z0: z, x1: x + 1, z1: z + 1, margin: 1.0, apron: 2.2 })
          break
        }
      }
    }
    const isWater = (x: number, z: number): boolean => {
      for (let y = height - 1; y >= 0; y--) {
        const num = world.get(x, y, z)
        if (!num) continue
        return liquid !== undefined && num < liquid.length && liquid[num] === 1
      }
      return true
    }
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
