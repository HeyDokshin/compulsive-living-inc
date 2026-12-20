/**
 * Worn ground: one byte per island column (0 untouched … 255 bare earth). Trails are laid between the
 * island's doors as a network (a spanning tree over them, each edge walked with A* that prefers ground
 * already worn, so trails merge like real desire lines), and grow wherever people keep walking. Grass
 * comes back slowly, but never over the laid trails.
 *
 * Pure (no three.js, no plugin API): tested in Vitest.
 */

export interface WearGrid {
  sizeX: number
  sizeZ: number
  /** Current wear. */
  data: Uint8Array
  /** The laid trails: wear never drops below this. */
  base: Uint8Array
}

export function createWear(sizeX: number, sizeZ: number): WearGrid {
  return { sizeX, sizeZ, data: new Uint8Array(sizeX * sizeZ), base: new Uint8Array(sizeX * sizeZ) }
}

/**
 * Wear a soft round patch around (x, z) (world blocks from the corner, may be fractional): `amount`
 * at the middle, nothing past `radius`. Returns how many columns crossed `threshold` upward.
 * `most`: this wear goes no higher (what is more worn already stays as it is).
 */
export function stamp(g: WearGrid, x: number, z: number, amount: number, radius: number, threshold = 128, into: Uint8Array = g.data, most = 255): number {
  let crossed = 0
  const r = Math.max(0.5, radius)
  for (let cz = Math.floor(z - r); cz <= Math.floor(z + r); cz++)
    for (let cx = Math.floor(x - r); cx <= Math.floor(x + r); cx++) {
      if (cx < 0 || cz < 0 || cx >= g.sizeX || cz >= g.sizeZ) continue
      const d = Math.hypot(cx + 0.5 - x, cz + 0.5 - z) / r
      if (d >= 1) continue
      const i = cx + cz * g.sizeX
      const before = into[i]!
      const after = Math.max(before, Math.min(most, Math.round(before + amount * (1 - d * d))))
      into[i] = after
      if (before < threshold && after >= threshold) crossed++
    }
  return crossed
}

/** Grass grows back: every column loses `amount`, but not below the laid trails. Returns how many fell below `threshold`. */
export function regrow(g: WearGrid, amount: number, threshold = 128): number {
  let crossed = 0
  for (let i = 0; i < g.data.length; i++) {
    const before = g.data[i]!
    const after = Math.max(g.base[i]!, before - amount)
    g.data[i] = after
    if (before >= threshold && after < threshold) crossed++
  }
  return crossed
}

/** What the trail finder needs to know about the island. */
export interface Ground {
  sizeX: number
  sizeZ: number
  /** Cost of stepping onto a column (Infinity: can't — water, a house); about 1 on open ground. */
  cost(i: number): number
  /** Can one step between these two neighbouring columns (e.g. not up a cliff)? */
  step(from: number, to: number): boolean
  /** Extra cost of that step (e.g. climbing a terrace); none by default. */
  stepCost?(from: number, to: number): number
}

const DIRS = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, Math.SQRT2],
  [1, -1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [-1, -1, Math.SQRT2],
] as const

/** Binary heap of indices by priority (A*'s open list). */
class Heap {
  private items: number[] = []
  private prio: number[] = []
  get size(): number {
    return this.items.length
  }
  push(item: number, p: number): void {
    const a = this.items
    const q = this.prio
    let i = a.length
    a.push(item)
    q.push(p)
    while (i > 0) {
      const parent = (i - 1) >> 1
      if (q[parent]! <= p) break
      a[i] = a[parent]!
      q[i] = q[parent]!
      i = parent
    }
    a[i] = item
    q[i] = p
  }
  pop(): number {
    const a = this.items
    const q = this.prio
    const top = a[0]!
    const last = a.pop()!
    const lp = q.pop()!
    if (a.length) {
      let i = 0
      for (;;) {
        const l = i * 2 + 1
        const r = l + 1
        let m = i
        let mp = lp
        if (l < a.length && q[l]! < mp) ((m = l), (mp = q[l]!))
        if (r < a.length && q[r]! < mp) ((m = r), (mp = q[r]!))
        if (m === i) break
        a[i] = a[m]!
        q[i] = q[m]!
        i = m
      }
      a[i] = last
      q[i] = lp
    }
    return top
  }
}

/**
 * Cheapest way (8 neighbours, no corner cutting past what can't be stepped on) from any of `from` to
 * any of `to` (column indices). Columns along it, start first; null if there is none.
 */
export function findPath(g: Ground, from: readonly number[], to: readonly number[], discount?: (i: number) => number): number[] | null {
  const n = g.sizeX * g.sizeZ
  const goal = new Uint8Array(n)
  let gx = 0
  let gz = 0
  for (const t of to) {
    goal[t] = 1
    gx += t % g.sizeX
    gz += Math.floor(t / g.sizeX)
  }
  if (!to.length) return null
  gx /= to.length
  gz /= to.length
  // distance to the goals' middle (admissible enough for goals close together, like a door's cells)
  const h = (i: number) => Math.hypot((i % g.sizeX) - gx, Math.floor(i / g.sizeX) - gz) * 0.4
  const dist = new Float32Array(n).fill(Infinity)
  const prev = new Int32Array(n).fill(-1)
  const done = new Uint8Array(n)
  const open = new Heap()
  for (const f of from) {
    if (!Number.isFinite(g.cost(f))) continue
    dist[f] = 0
    open.push(f, h(f))
  }
  while (open.size) {
    const i = open.pop()
    if (done[i]) continue
    done[i] = 1
    if (goal[i]) {
      const path: number[] = []
      for (let c = i; c >= 0; c = prev[c]!) path.push(c)
      return path.reverse()
    }
    const x = i % g.sizeX
    const z = Math.floor(i / g.sizeX)
    for (const [dx, dz, len] of DIRS) {
      const nx = x + dx
      const nz = z + dz
      if (nx < 0 || nz < 0 || nx >= g.sizeX || nz >= g.sizeZ) continue
      const j = nx + nz * g.sizeX
      if (done[j]) continue
      const c = g.cost(j)
      if (!Number.isFinite(c) || !g.step(i, j)) continue
      // diagonals only where both sides could be walked too
      if (dx && dz && (!Number.isFinite(g.cost(x + dx + z * g.sizeX)) || !Number.isFinite(g.cost(x + (z + dz) * g.sizeX)))) continue
      const d = dist[i]! + len * c * (discount ? discount(j) : 1) + (g.stepCost ? g.stepCost(i, j) : 0)
      if (d < dist[j]!) {
        dist[j] = d
        prev[j] = i
        open.push(j, d + h(j))
      }
    }
  }
  return null
}

/** Places trails run between: the cells one steps out onto (a door's step), each place one or a few cells. */
export type Anchor = readonly number[]

/**
 * A network of trails joining the anchors: the shortest tree over their straight distances (Prim),
 * each edge walked on the ground, later trails drawn to the ones already laid. The cells of each trail.
 */
export function trailNetwork(g: Ground, anchors: readonly Anchor[], reuse = 0.45): number[][] {
  const live = anchors.filter((a) => a.length)
  if (live.length < 2) return []
  const centre = (a: Anchor) => {
    let x = 0
    let z = 0
    for (const i of a) {
      x += i % g.sizeX
      z += Math.floor(i / g.sizeX)
    }
    return [x / a.length, z / a.length] as const
  }
  const pts = live.map(centre)
  const inTree = new Uint8Array(live.length)
  inTree[0] = 1
  const used = new Uint8Array(g.sizeX * g.sizeZ)
  const trails: number[][] = []
  for (let k = 1; k < live.length; k++) {
    let best = -1
    let from = -1
    let bd = Infinity
    for (let a = 0; a < live.length; a++) {
      if (!inTree[a]) continue
      for (let b = 0; b < live.length; b++) {
        if (inTree[b]) continue
        const d = Math.hypot(pts[a]![0] - pts[b]![0], pts[a]![1] - pts[b]![1])
        if (d < bd) ((bd = d), (best = b), (from = a))
      }
    }
    if (best < 0) break
    inTree[best] = 1
    const path = findPath(g, live[best]!, live[from]!, (i) => (used[i] ? reuse : 1))
    if (!path) continue
    for (const i of path) used[i] = 1
    trails.push(path)
  }
  return trails
}

/**
 * Lay trails into the grid's base (and wear): a stroke `width` blocks wide along each, its width
 * wandering a little (deterministic per column).
 */
export function layTrails(g: WearGrid, trails: readonly number[][], width: number, seed: number): void {
  for (const t of trails)
    for (const i of t) {
      const x = (i % g.sizeX) + 0.5
      const z = Math.floor(i / g.sizeX) + 0.5
      const wob = hash(i, seed)
      stamp(g, x, z, 255, width * (0.75 + 0.5 * wob), 128, g.base)
    }
  for (let i = 0; i < g.data.length; i++) g.data[i] = Math.max(g.data[i]!, g.base[i]!)
}

function hash(i: number, seed: number): number {
  let h = (i * 374761393 + seed * 668265263) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/** Run-length code for saves: [value, count, value, count…] as a compact string of base-36 pairs. */
export function encodeRuns(data: Uint8Array): string {
  const out: string[] = []
  let i = 0
  while (i < data.length) {
    const v = data[i]!
    let n = 1
    while (i + n < data.length && data[i + n] === v) n++
    out.push(v.toString(36) + ':' + n.toString(36))
    i += n
  }
  return out.join(',')
}

export function decodeRuns(s: string, length: number): Uint8Array | null {
  const out = new Uint8Array(length)
  let i = 0
  if (s)
    for (const part of s.split(',')) {
      const [v, n] = part.split(':')
      const value = parseInt(v ?? '', 36)
      const count = parseInt(n ?? '', 36)
      if (!(value >= 0 && value <= 255) || !(count > 0) || i + count > length) return null
      out.fill(value, i, i + count)
      i += count
    }
  return i === length ? out : null
}
