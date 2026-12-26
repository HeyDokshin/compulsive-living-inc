/** Grids of the island's cells: the sea round it, the largest piece of land, water shut in by it, a share of its heights. */
import type { SurfaceRect } from '@sdk'
import type { Config, TerrainData } from './genConfig'

/** Ring between `inner` and `outer` units around [0, sx] × [0, sz], split into `cell`-sized quads. */
export function seaRing(sx: number, sz: number, inner: number, outer: number, cell: number): SurfaceRect[] {
  const a = -outer
  const b = -inner
  return [
    [a, a, sx + outer, b, cell],
    [a, sz + inner, sx + outer, sz + outer, cell],
    [a, b, b, sz + inner, cell],
    [sx + inner, b, sx + outer, sz + inner, cell],
  ]
}

/** Cut rects into tiles of at most `cells` grid cells a side (drawn and hidden one by one). */
export function tileRects(rects: readonly SurfaceRect[], cells: number): SurfaceRect[] {
  const out: SurfaceRect[] = []
  for (const [x0, z0, x1, z1, cell = 1] of rects) {
    const size = cell * cells
    for (let z = z0; z < z1; z += size) for (let x = x0; x < x1; x += size) out.push([x, z, Math.min(x1, x + size), Math.min(z1, z + size), cell])
  }
  return out
}

/** Height of the sea bed surface outside the world (matches the in-world floor near the edge). */
export function seaBedY(sea: number, cfg: Config): number {
  return Math.max(1, sea - cfg.island.oceanDepth - 1)
}

/** Where one stands on a land level: the ground, or `height` blocks higher. The sea is level with the ground. */
export function groundOfTier(ground: number, tier: number, height: number): number {
  return ground + Math.min(1, Math.max(0, tier)) * height
}

export const NEIGHBOURS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const

/** Flood fill from `starts` over cells where `pass(i)` is true; returns visited flags. */
export function flood(sizeX: number, sizeZ: number, starts: number[], pass: (i: number) => boolean): Uint8Array {
  const seen = new Uint8Array(sizeX * sizeZ)
  const queue: number[] = []
  for (const s of starts) if (pass(s) && !seen[s]) ((seen[s] = 1), queue.push(s))
  for (let head = 0; head < queue.length; head++) {
    const i = queue[head]!
    const x = i % sizeX
    const z = (i / sizeX) | 0
    for (const [dx, dz] of NEIGHBOURS) {
      const nx = x + dx
      const nz = z + dz
      if (nx < 0 || nz < 0 || nx >= sizeX || nz >= sizeZ) continue
      const j = nx + nz * sizeX
      if (!seen[j] && pass(j)) ((seen[j] = 1), queue.push(j))
    }
  }
  return seen
}

/** The 4-connected pieces of a mask: which one each cell is of (−1: none), and how many cells each has. */
export function pieces(mask: ArrayLike<number>, sizeX: number, sizeZ: number): { label: Int32Array; sizes: number[] } {
  const label = new Int32Array(mask.length).fill(-1)
  const queue = new Int32Array(mask.length)
  const sizes: number[] = []
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || label[start] !== -1) continue
    const id = sizes.length
    label[start] = id
    queue[0] = start
    let tail = 1
    for (let head = 0; head < tail; head++) {
      const i = queue[head]!
      const x = i % sizeX
      if (x + 1 < sizeX && mask[i + 1] && label[i + 1] === -1) ((label[i + 1] = id), (queue[tail++] = i + 1))
      if (x > 0 && mask[i - 1] && label[i - 1] === -1) ((label[i - 1] = id), (queue[tail++] = i - 1))
      if (i + sizeX < sizeX * sizeZ && mask[i + sizeX] && label[i + sizeX] === -1) ((label[i + sizeX] = id), (queue[tail++] = i + sizeX))
      if (i >= sizeX && mask[i - sizeX] && label[i - sizeX] === -1) ((label[i - sizeX] = id), (queue[tail++] = i - sizeX))
    }
    sizes.push(tail)
  }
  return { label, sizes }
}

/** Water not connected to the world border becomes land. */
export function fillEnclosedWater(land: Uint8Array, sizeX: number, sizeZ: number): void {
  const border: number[] = []
  for (let x = 0; x < sizeX; x++) border.push(x, x + (sizeZ - 1) * sizeX)
  for (let z = 0; z < sizeZ; z++) border.push(z * sizeX, sizeX - 1 + z * sizeX)
  const sea = flood(sizeX, sizeZ, border, (i) => !land[i])
  for (let i = 0; i < land.length; i++) if (!land[i] && !sea[i]) land[i] = 1
}

/** How far each cell is from the nearest cell of a mask, about as the crow flies (a step aslant counts 1.4). */
export function distanceTo(mask: ArrayLike<number>, sizeX: number, sizeZ: number): Float32Array {
  const d = new Float32Array(mask.length)
  const D = Math.SQRT2
  for (let i = 0; i < d.length; i++) d[i] = mask[i] ? 0 : 1e6
  for (let z = 0; z < sizeZ; z++)
    for (let x = 0; x < sizeX; x++) {
      const i = x + z * sizeX
      let v = d[i]!
      if (x > 0) v = Math.min(v, d[i - 1]! + 1)
      if (z > 0) {
        v = Math.min(v, d[i - sizeX]! + 1)
        if (x > 0) v = Math.min(v, d[i - sizeX - 1]! + D)
        if (x + 1 < sizeX) v = Math.min(v, d[i - sizeX + 1]! + D)
      }
      d[i] = v
    }
  for (let z = sizeZ - 1; z >= 0; z--)
    for (let x = sizeX - 1; x >= 0; x--) {
      const i = x + z * sizeX
      let v = d[i]!
      if (x + 1 < sizeX) v = Math.min(v, d[i + 1]! + 1)
      if (z + 1 < sizeZ) {
        v = Math.min(v, d[i + sizeX]! + 1)
        if (x + 1 < sizeX) v = Math.min(v, d[i + sizeX + 1]! + D)
        if (x > 0) v = Math.min(v, d[i + sizeX - 1]! + D)
      }
      d[i] = v
    }
  return d
}

/** The cells of a mask that some `k` × `k` square of its own cells covers: what is narrower than `k` is taken off. */
export function trimmed(mask: Uint8Array, sizeX: number, sizeZ: number, k: number): Uint8Array {
  // `run[i]`: the side of the biggest square of the mask with its far corner in the cell
  const run = new Int16Array(mask.length)
  const out = new Uint8Array(mask.length)
  for (let z = 0; z < sizeZ; z++)
    for (let x = 0; x < sizeX; x++) {
      const i = x + z * sizeX
      if (!mask[i]) continue
      run[i] = x && z ? Math.min(run[i - 1]!, run[i - sizeX]!, run[i - sizeX - 1]!) + 1 : 1
      if (run[i]! >= k) for (let dz = 0; dz < k; dz++) out.fill(1, i - dz * sizeX - k + 1, i - dz * sizeX + 1)
    }
  return out
}

/** A mask with no part of it, and no gap in it, narrower than `k` cells: its edge goes in calm runs. */
export function calm(mask: Uint8Array, sizeX: number, sizeZ: number, k: number): Uint8Array {
  let m = mask
  for (let pass = 0; pass < 2; pass++) {
    m = trimmed(m, sizeX, sizeZ, k)
    const gaps = trimmed(
      m.map((v) => 1 - v),
      sizeX,
      sizeZ,
      k,
    )
    m = gaps.map((v) => 1 - v)
  }
  return m
}

/** How many cells of a mask lie in any rectangle, in constant time. */
export class Counts {
  private sum: Int32Array
  constructor(
    mask: ArrayLike<number>,
    private sizeX: number,
    private sizeZ: number,
  ) {
    const w = sizeX + 1
    this.sum = new Int32Array(w * (sizeZ + 1))
    for (let z = 0; z < sizeZ; z++) {
      let row = 0
      for (let x = 0; x < sizeX; x++) {
        if (mask[x + z * sizeX]) row++
        this.sum[(z + 1) * w + x + 1] = this.sum[z * w + x + 1]! + row
      }
    }
  }
  /** From (x0, z0) to (x1, z1), both with; what is off the map is not counted. */
  in(x0: number, z0: number, x1: number, z1: number): number {
    const w = this.sizeX + 1
    const a = Math.max(0, Math.min(x0, x1))
    const b = Math.max(0, Math.min(z0, z1))
    const c = Math.min(this.sizeX, Math.max(x0, x1) + 1)
    const d = Math.min(this.sizeZ, Math.max(z0, z1) + 1)
    if (c <= a || d <= b) return 0
    return this.sum[d * w + c]! - this.sum[b * w + c]! - this.sum[d * w + a]! + this.sum[b * w + a]!
  }
}

/** BFS distance (in 4-connected cells) from every cell to the nearest ocean cell. */
export function computeOceanDistance(t: TerrainData, sizeX: number, sizeZ: number): Int16Array {
  const dist = t.oceanDistance
  dist.fill(-1)
  const queue: number[] = []
  for (let i = 0; i < dist.length; i++) {
    if (!t.land[i]) {
      dist[i] = 0
      queue.push(i)
    }
  }
  for (let head = 0; head < queue.length; head++) {
    const i = queue[head]!
    const x = i % sizeX
    const z = (i / sizeX) | 0
    const next = dist[i]! + 1
    for (const [dx, dz] of NEIGHBOURS) {
      const nx = x + dx
      const nz = z + dz
      if (nx < 0 || nz < 0 || nx >= sizeX || nz >= sizeZ) continue
      const j = nx + nz * sizeX
      if (dist[j] !== -1) continue
      dist[j] = next
      queue.push(j)
    }
  }
  return dist
}
