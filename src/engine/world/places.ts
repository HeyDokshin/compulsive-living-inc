/**
 * Places on the island for stories (pure, tested in tests/plugins/lighthouse/lighthouse.test.ts): the lighthouse's
 * cape, a beach, a river mouth, the top of a hill… found in any generated island from its land,
 * water, trees and flowers. Every kind scores the cells it likes; picks keep apart from each other.
 */

export type WaterKind = 'sea' | 'river' | 'pond'

export interface IslandMap {
  sizeX: number
  sizeZ: number
  /** Height one stands at on a land column; null — water on top (or off the island). */
  land(x: number, z: number): number | null
  water(x: number, z: number): WaterKind | null
  sand(x: number, z: number): boolean
  /** A tree / a flower grows in the cell (optional: without them groves and meadows aren't found). */
  tree?(x: number, z: number): boolean
  flower?(x: number, z: number): boolean
}

/** The map of an island from its world: heights and blocks, the water in it, what grows where; `beach` — is a block beach sand (`#core:beach`). */
export function islandMap(
  w: { sizeX: number; sizeZ: number; surfaceY(x: number, z: number): number; getBlock(x: number, y: number, z: number): string },
  water: ((x: number, z: number) => WaterKind | null) | null,
  grows: { trees: Iterable<{ x: number; z: number }>; flowers: Iterable<{ x: number; z: number }> },
  beach: (block: string) => boolean,
): IslandMap {
  const cells = (at: Iterable<{ x: number; z: number }>) => {
    const set = new Set<number>()
    for (const p of at) set.add(Math.floor(p.z) * w.sizeX + Math.floor(p.x))
    return set
  }
  const trees = cells(grows.trees)
  const flowers = cells(grows.flowers)
  const inside = (x: number, z: number) => x >= 0 && z >= 0 && x < w.sizeX && z < w.sizeZ
  const kind = (x: number, z: number) => (inside(x, z) ? (water?.(x, z) ?? null) : 'sea')
  return {
    sizeX: w.sizeX,
    sizeZ: w.sizeZ,
    water: kind,
    land: (x, z) => {
      if (!inside(x, z) || kind(x, z)) return null
      const y = w.surfaceY(x, z)
      return y > 0 ? y : null
    },
    sand: (x, z) => inside(x, z) && beach(w.getBlock(x, w.surfaceY(x, z) - 1, z)),
    tree: (x, z) => trees.has(z * w.sizeX + x),
    flower: (x, z) => flowers.has(z * w.sizeX + x),
  }
}

export const PLACE_KINDS = ['cape', 'shore', 'river_mouth', 'river', 'pond', 'falls', 'peak', 'cliff', 'grove', 'meadow', 'far'] as const
export type PlaceKind = (typeof PLACE_KINDS)[number]

export interface Place {
  x: number
  z: number
  score: number
}

/** Counts of a mask in any square, in constant time (a summed-area table). */
class Area {
  private sum: Int32Array
  constructor(
    private sx: number,
    private sz: number,
    on: (x: number, z: number) => boolean,
  ) {
    const w = sx + 1
    this.sum = new Int32Array(w * (sz + 1))
    for (let z = 0; z < sz; z++) {
      let row = 0
      for (let x = 0; x < sx; x++) {
        if (on(x, z)) row++
        this.sum[(z + 1) * w + x + 1] = this.sum[z * w + x + 1]! + row
      }
    }
  }
  /** How many cells within `r` (a square) of (x, z). */
  count(x: number, z: number, r: number): number {
    const w = this.sx + 1
    const x0 = Math.max(0, x - r)
    const z0 = Math.max(0, z - r)
    const x1 = Math.min(this.sx, x + r + 1)
    const z1 = Math.min(this.sz, z + r + 1)
    if (x1 <= x0 || z1 <= z0) return 0
    return this.sum[z1 * w + x1]! - this.sum[z0 * w + x1]! - this.sum[z1 * w + x0]! + this.sum[z0 * w + x0]!
  }
}

/** A small, steady wobble per cell: ties break the same way on the same island, but not in rows. */
export function jitter(x: number, z: number, seed: number): number {
  let h = Math.imul(x + 1, 0x27d4eb2d) ^ Math.imul(z + 1, 0x165667b1) ^ seed
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b)
  h ^= h >>> 13
  return ((h >>> 0) % 1000) / 1000
}

/** Scores every kind of place on one island (masks are made once). */
export class PlaceFinder {
  private sea: Area
  private river: Area
  private pond: Area
  private landA: Area
  private trees: Area | null
  private flowers: Area | null
  private cache = new Map<PlaceKind, Place[]>()
  private cx: number
  private cz: number
  private maxD: number

  constructor(
    private map: IslandMap,
    private seed = 0,
    /** Cells to the water or the drop a place is beside (things keep off the very edge). */
    private off = 1,
  ) {
    const { sizeX: sx, sizeZ: sz } = map
    this.sea = new Area(sx, sz, (x, z) => map.water(x, z) === 'sea')
    this.river = new Area(sx, sz, (x, z) => map.water(x, z) === 'river')
    this.pond = new Area(sx, sz, (x, z) => map.water(x, z) === 'pond')
    this.landA = new Area(sx, sz, (x, z) => map.land(x, z) !== null)
    this.trees = map.tree ? new Area(sx, sz, (x, z) => map.tree!(x, z)) : null
    this.flowers = map.flower ? new Area(sx, sz, (x, z) => map.flower!(x, z)) : null
    // the middle of the land (not of the map: islands aren't always centred)
    let n = 0
    let ax = 0
    let az = 0
    for (let z = 0; z < sz; z++)
      for (let x = 0; x < sx; x++)
        if (map.land(x, z) !== null) {
          n++
          ax += x
          az += z
        }
    this.cx = n ? ax / n : sx / 2
    this.cz = n ? az / n : sz / 2
    this.maxD = Math.hypot(sx, sz) / 2
  }

  /** How good (x, z) is for the kind: higher is better, -Infinity — not this kind at all. */
  score(kind: PlaceKind, x: number, z: number): number {
    const m = this.map
    const h = m.land(x, z)
    if (h === null) return -Infinity
    const j = jitter(x, z, this.seed) * 0.05
    const away = Math.hypot(x - this.cx, z - this.cz) / this.maxD
    switch (kind) {
      case 'cape': {
        // a point of land with the sea on many sides, near the water
        if (this.sea.count(x, z, this.off + 1) === 0) return -Infinity
        return this.sea.count(x, z, 7) / 225 + away * 0.2 + j
      }
      case 'shore':
        return m.sand(x, z) && this.sea.count(x, z, 2) > 0 ? away + j : -Infinity
      case 'river_mouth': {
        const r = this.river.count(x, z, 3)
        const s = this.sea.count(x, z, 3)
        return r && s ? Math.min(r, s) / 10 + j : -Infinity
      }
      case 'river':
        return this.river.count(x, z, this.off) && !this.sea.count(x, z, 5) ? this.river.count(x, z, 2) / 10 + j : -Infinity
      case 'pond':
        return this.pond.count(x, z, this.off) ? this.pond.count(x, z, 3) / 20 + j : -Infinity
      case 'falls': {
        // by a river where the land steps down: water falls there
        if (!this.river.count(x, z, this.off)) return -Infinity
        const drop = this.drop(x, z, this.off + 1)
        return drop > 0 ? drop + j : -Infinity
      }
      case 'peak':
        // high, with room around: the top of a hill rather than one tall block
        return h + this.landA.count(x, z, 2) / 25 + j
      case 'cliff': {
        const drop = this.drop(x, z, this.off)
        return drop > 0 && !this.sea.count(x, z, 1) ? drop + away * 0.5 + j : -Infinity
      }
      case 'grove':
        return this.trees ? (this.trees.count(x, z, 3) ? this.trees.count(x, z, 3) + j : -Infinity) : -Infinity
      case 'meadow':
        return this.flowers ? (this.flowers.count(x, z, 3) ? this.flowers.count(x, z, 3) + j : -Infinity) : -Infinity
      case 'far':
        return away + j
    }
  }

  /** The cells best for a kind, best first (every `step`-th cell looked at). */
  rank(kind: PlaceKind, step = 1): Place[] {
    const key = kind
    let out = this.cache.get(key)
    if (out) return out
    out = []
    for (let z = 0; z < this.map.sizeZ; z += step)
      for (let x = 0; x < this.map.sizeX; x += step) {
        const score = this.score(kind, x, z)
        if (score > -Infinity) out.push({ x, z, score })
      }
    out.sort((a, b) => b.score - a.score || a.z - b.z || a.x - b.x)
    this.cache.set(key, out)
    return out
  }

  /**
   * Places for a list of wishes, in order: each the best of its kind at least `spacing` from those
   * already picked and from `avoid`; a kind this island hasn't got falls back to `far`.
   * `fits` turns down cells the caller can't use (something stands there).
   */
  pick(
    wishes: ReadonlyArray<{ id: string; kind: PlaceKind }>,
    opts: { spacing: number; avoid?: ReadonlyArray<{ x: number; z: number }>; fits?: (x: number, z: number) => boolean },
  ): Record<string, { x: number; z: number }> {
    const taken: Array<{ x: number; z: number }> = [...(opts.avoid ?? [])]
    const out: Record<string, { x: number; z: number }> = {}
    const free = (p: { x: number; z: number }) => taken.every((t) => Math.hypot(t.x - p.x, t.z - p.z) >= opts.spacing) && (!opts.fits || opts.fits(p.x, p.z))
    for (const w of wishes) {
      const p = this.rank(w.kind).find(free) ?? this.rank('far').find(free)
      if (!p) continue
      out[w.id] = { x: p.x, z: p.z }
      taken.push(p)
    }
    return out
  }

  /** The biggest step down from (x, z) to land within `r`. */
  private drop(x: number, z: number, r: number): number {
    const h = this.map.land(x, z)!
    let best = 0
    for (let dz = -r; dz <= r; dz++)
      for (let dx = -r; dx <= r; dx++) {
        const o = this.map.land(x + dx, z + dz)
        if (o !== null && h - o > best) best = h - o
      }
    return best
  }
}
