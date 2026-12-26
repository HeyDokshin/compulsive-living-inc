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

/** Land never reaches beyond this fraction of the half-size, so the island is always surrounded by sea. */
export const MAX_LAND_RADIUS = 0.9

/** Value below which `fraction` of ALL cells lie (Infinity-valued cells count as above). */
export function quantile(values: Float32Array, fraction: number): number {
  const finite = Array.from(values)
    .filter(Number.isFinite)
    .sort((a, b) => a - b)
  if (!finite.length) return 0
  const k = Math.floor(Math.max(0, Math.min(1, fraction)) * values.length)
  if (k >= finite.length) return finite[finite.length - 1]! + 1e-6
  return finite[k]!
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

/** Keep only the biggest 4-connected piece of land. */
export function keepLargestComponent(land: Uint8Array, sizeX: number, sizeZ: number): Uint8Array {
  const label = new Int32Array(land.length).fill(-1)
  let best = -1
  let bestSize = 0
  let next = 0
  for (let i = 0; i < land.length; i++) {
    if (!land[i] || label[i] !== -1) continue
    const comp = flood(sizeX, sizeZ, [i], (j) => land[j] === 1 && label[j] === -1)
    let count = 0
    for (let j = 0; j < comp.length; j++) if (comp[j]) ((label[j] = next), count++)
    if (count > bestSize) [best, bestSize] = [next, count]
    next++
  }
  const out = new Uint8Array(land.length)
  for (let i = 0; i < land.length; i++) if (label[i] === best) out[i] = 1
  return out
}

/** Water not connected to the world border becomes land (lagoons inside the island). */
export function fillEnclosedWater(land: Uint8Array, sizeX: number, sizeZ: number): void {
  const border: number[] = []
  for (let x = 0; x < sizeX; x++) border.push(x, x + (sizeZ - 1) * sizeX)
  for (let z = 0; z < sizeZ; z++) border.push(z * sizeX, sizeX - 1 + z * sizeX)
  const sea = flood(sizeX, sizeZ, border, (i) => !land[i])
  for (let i = 0; i < land.length; i++) if (!land[i] && !sea[i]) land[i] = 1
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
