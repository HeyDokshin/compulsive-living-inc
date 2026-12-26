/** Fresh water of a plan (pure): falls off the hills, rivers winding to the sea and widening on the way, a lake, ponds. */
import { clamp, smoothstep, smin, WATER_POND, WATER_RIVER } from './genConfig'
import { disc, type Draft, fromKept, fromLow, fromRaised, fromSea, fromWater, inside, mark, pickCell, rounded } from './genDraft'
import { Counts } from './genGrid'

interface Cell {
  x: number
  z: number
}

const WAYS = [
  [0, 1],
  [1, 0],
  [-1, 0],
  [0, -1],
] as const

/** Water on the ground within `r` of a place; raised land and what is kept open are left alone. */
function flood(d: Draft, x: number, z: number, r: number, kind: number): void {
  disc(d, x, z, r, (i) => {
    if (d.land[i] && d.tier[i] === 0 && !d.keep[i] && !d.water[i]) d.water[i] = kind
  })
}

/**
 * A waterfall `wide` cells across: where a cliff faces a side squarely, straightened for as long as the lip needs, the
 * spring back on the hill, a pool at its foot. Returns the pool's middle.
 */
export function fall(d: Draft, wide: number, spring: number): (Cell & { r: number }) | null {
  const { sizeX, sizeZ, rng } = d
  const up = new Counts(
    d.tier.map((v, i) => (v > 0 && !d.water[i] && !d.stacks[i] ? 1 : 0)),
    sizeX,
    sizeZ,
  )
  const low = new Counts(
    d.tier.map((v, i) => (v === 0 && !d.water[i] && !d.keep[i] ? 1 : 0)),
    sizeX,
    sizeZ,
  )
  const sea = fromSea(d)
  const wet = fromWater(d)
  const pool = wide / 2 + (wide > 3 ? 2.6 : 1.7)
  const front = Math.ceil(pool * 2 + 2)
  const half = Math.ceil(wide / 2) + 3
  const deep = Math.ceil(spring * 2 + 6)
  let best = 0.72
  let at: { x: number; z: number; dx: number; dz: number } | null = null
  for (let z = 3; z < sizeZ - 3; z++)
    for (let x = 3; x < sizeX - 3; x++) {
      const i = x + z * sizeX
      if (d.tier[i]! <= 0 || d.stacks[i] || sea[i]! < pool + 5 || wet[i]! < 12) continue
      for (const [dx, dz] of WAYS) {
        const j = i + dx + dz * sizeX
        if (d.tier[j] !== 0) continue
        // (across the fall: `s` to either side)
        const [sx, sz] = [Math.abs(dz) * half, Math.abs(dx) * half]
        const behind = up.in(x - sx - dx * deep, z - sz - dz * deep, x + sx, z + sz) / ((2 * half + 1) * (deep + 1))
        const before = low.in(x - sx + dx, z - sz + dz, x + sx + dx * front, z + sz + dz * front) / ((2 * half + 1) * front)
        // seen from where the camera usually is: a fall that faces it is worth more
        const fit = Math.min(behind, before) + (behind + before) * 0.1 + (dz > 0 || dx > 0 ? 0.08 : 0) + rng() * 0.06
        if (Math.min(behind, before) > 0.6 && fit > best) ((best = fit), (at = { x, z, dx, dz }))
      }
    }
  if (!at) return null
  const { x, z, dx, dz } = at
  // `t` out over the edge (0: the lip), `s` along it from its middle
  const cell = (t: number, s: number) => ({ x: x + dx * t + Math.abs(dz) * s, z: z + dz * t + Math.abs(dx) * s })
  const each = (t0: number, t1: number, s0: number, s1: number, put: (i: number) => void) => {
    for (let t = t0; t <= t1; t++)
      for (let s = s0; s <= s1; s++) {
        const c = cell(t, s)
        if (inside(d, c.x, c.z) && d.land[c.x + c.z * sizeX]) put(c.x + c.z * sizeX)
      }
  }
  each(-deep, 0, -half, half, (i) => void (d.keep[i] || (d.tier[i] = 1)))
  each(1, front, -half, half, (i) => void (d.tier[i] = 0))
  // the top: a spring well back from every edge, a stream from it, as wide as the lip over its last cells
  const s0 = -Math.floor((wide - 1) / 2)
  const s1 = s0 + wide - 1
  const mid = (s0 + s1) / 2
  const back = -(spring + 3.5)
  const source = { x: x + dx * back + Math.abs(dz) * mid, z: z + dz * back + Math.abs(dx) * mid }
  const top = (cx: number, cz: number, r: number) =>
    disc(d, cx, cz, r + 2.3, (i, far) => {
      if (!d.land[i] || d.keep[i]) return
      const [px, pz] = [(i % sizeX) - x, Math.floor(i / sizeX) - z]
      if (px * dx + pz * dz > 0) return
      d.tier[i] = 1
      if (far <= r) d.water[i] = WATER_RIVER
    })
  top(source.x, source.z, spring)
  each(Math.ceil(back), 0, s0, s1, (i) => void (d.tier[i] === 1 && (d.water[i] = WATER_RIVER)))
  const foot = { x: x + dx * (pool - 0.4) + Math.abs(dz) * mid, z: z + dz * (pool - 0.4) + Math.abs(dx) * mid }
  each(1, 2, s0, s1, (i) => void (d.water[i] = WATER_RIVER))
  flood(d, foot.x, foot.z, pool, WATER_RIVER)
  d.waterfalls++
  return { ...foot, r: pool }
}

/** Steps to the eight cells round, and what they cost at the least. */
const STEPS = [
  [1, 0, 5],
  [-1, 0, 5],
  [0, 1, 5],
  [0, -1, 5],
  [1, 1, 7],
  [1, -1, 7],
  [-1, 1, 7],
  [-1, -1, 7],
] as const
const DEAREST = 14

/**
 * The way of a river from `from` to the sea: over the ground, off the cliffs, the green and other water, winding where
 * the ground (noise) lets it. Of all the shores it could reach, the one that makes a river of a good length.
 */
function course(d: Draft, from: Cell, start: number): Cell[] | null {
  const { sizeX, sizeZ, k } = d
  const { shortest, longest, meander, mouth } = d.cfg.rivers
  const n = sizeX * sizeZ
  const raised = fromRaised(d)
  const sea = fromSea(d)
  const kept = fromKept(d)
  const wet = fromWater(d)
  const winding = d.noise('meander')
  const off = d.rng() * 50
  const cost = new Uint8Array(n)
  for (let z = 1; z < sizeZ - 1; z++)
    for (let x = 1; x < sizeX - 1; x++) {
      const i = x + z * sizeX
      const near = Math.hypot(x - from.x, z - from.z) < start
      if (!d.land[i] || d.tier[i] !== 0 || d.keep[i]) continue
      if (!near && (raised[i]! < 2.5 || kept[i]! < 4 || wet[i]! < 6)) continue
      // (down to the shore the short way, not along it)
      const along = sea[i]! < 11 * k ? 8 : 0
      cost[i] = clamp(Math.round(1 + along + (winding(x * 0.06 + off, z * 0.06) * 0.5 + 0.5) * meander * 2 + (raised[i]! < 5 ? 1 : 0)), 1, DEAREST)
    }
  const far = new Int32Array(n).fill(-1)
  const back = new Int32Array(n).fill(-1)
  const steps = new Float32Array(n)
  // (whole costs: cells wait in as many heaps as there are costs ahead, so none is ever sorted)
  const heaps: number[][] = Array.from({ length: DEAREST * 7 + 1 }, () => [])
  const at0 = Math.floor(from.x) + Math.floor(from.z) * sizeX
  heaps[0]!.push(at0)
  far[at0] = 0
  let best = -Infinity
  let end = -1
  for (let c = 0, waiting = 1; waiting > 0; c++) {
    const heap = heaps[c % heaps.length]!
    while (heap.length) {
      const i = heap.pop()!
      waiting--
      if (far[i] !== c) continue
      const [x, z] = [i % sizeX, Math.floor(i / sizeX)]
      if (sea[i]! < 1.5) {
        const long = steps[i]! / k
        const land = Math.hypot(x - d.landing.x, z - d.landing.z) / k
        if (long >= shortest && long <= longest && land > 20) {
          // long enough to follow, not all round the island
          const good = -Math.abs(long - (shortest + longest) * 0.42) / 20 - (c / 5 / Math.max(1, steps[i]!)) * 0.2
          if (good > best) ((best = good), (end = i))
        }
        continue
      }
      for (const [dx, dz, w] of STEPS) {
        const j = i + dx + dz * sizeX
        if (!cost[j]) continue
        const f = c + w * cost[j]!
        if (far[j] !== -1 && far[j]! <= f) continue
        far[j] = f
        back[j] = i
        steps[j] = steps[i]! + w / 5
        heaps[f % heaps.length]!.push(j)
        waiting++
      }
    }
  }
  if (end < 0) return null
  const cells: Cell[] = []
  for (let i = end; i >= 0; i = back[i]!) cells.push({ x: i % sizeX, z: Math.floor(i / sizeX) })
  cells.reverse()
  const way = rounded(cells.filter((_, i) => i % 5 === 0 || i === cells.length - 1))
  // out into the sea, so the mouth is as wide as the river
  const [p, q] = [way[Math.max(0, way.length - 5)]!, way[way.length - 1]!]
  const l = Math.hypot(q.x - p.x, q.z - p.z) || 1
  way.push({ x: q.x + ((q.x - p.x) / l) * mouth, z: q.z + ((q.z - p.z) / l) * mouth })
  return way
}

/** A river from `from` to the sea; `fork`: it parts round an islet at its mouth. False: there is no good way. */
export function river(d: Draft, from: Cell, start: number, fork = false): boolean {
  const way = course(d, from, start)
  if (!way) return false
  const { source, mouth } = d.cfg.rivers
  const width = d.noise('river-width')
  let long = 0
  for (let i = 1; i < way.length; i++) long += Math.hypot(way[i]!.x - way[i - 1]!.x, way[i]!.z - way[i - 1]!.z)
  const DELTA = 25 * d.k
  const parts = fork && long > DELTA + 10
  const end = way[way.length - 1]!
  if (parts) {
    // the land the river has brought: a little of it out into the sea
    const [hx, hz] = headingAt(way, long, long - DELTA * 0.35)
    const m = { x: end.x - hx * (mouth + 4), z: end.z - hz * (mouth + 4) }
    disc(d, m.x, m.z, 12.5 * d.k, (i) => {
      if (d.land[i]) return
      const [x, z] = [i % d.sizeX, Math.floor(i / d.sizeX)]
      if (Math.min(x, z, d.sizeX - 1 - x, d.sizeZ - 1 - z) < d.cfg.island.margin * d.k * 0.7) return
      d.land[i] = 1
      d.tier[i] = 0
    })
  }
  let gone = 0
  for (let i = 1; i < way.length; i++) {
    const [a, b] = [way[i - 1]!, way[i]!]
    const l = Math.hypot(b.x - a.x, b.z - a.z)
    for (let t = 0; t < l; t += 0.5) {
      const at = gone + t
      const x = a.x + ((b.x - a.x) * t) / l
      const z = a.z + ((b.z - a.z) * t) / l
      const wide = source + (mouth - source) * smoothstep(0, 1, at / long) + width(at * 0.09, 7.7) * 0.5
      const apart = parts ? smoothstep(long - DELTA, long - DELTA * 0.62, at) * (1 - 0.25 * smoothstep(long - DELTA * 0.3, long, at)) * 7.5 * d.k : 0
      if (apart < 0.6) flood(d, x, z, wide / 2, WATER_RIVER)
      else {
        const [nx, nz] = [-(b.z - a.z) / l, (b.x - a.x) / l]
        for (const side of [-1, 1]) flood(d, x + nx * apart * side, z + nz * apart * side, Math.max(1.3, wide * 0.36), WATER_RIVER)
      }
    }
    gone += l
  }
  if (parts) {
    const [hx, hz] = headingAt(way, long, long - DELTA * 0.3)
    mark(d, 'fork', end.x - hx * DELTA * 0.45, end.z - hz * DELTA * 0.45, 9 * d.k)
  }
  return true
}

/** Which way a line goes `far` along it. */
function headingAt(way: readonly Cell[], long: number, far: number): [number, number] {
  let gone = 0
  for (let i = 1; i < way.length; i++) {
    const [a, b] = [way[i - 1]!, way[i]!]
    const l = Math.hypot(b.x - a.x, b.z - a.z)
    gone += l
    if (gone >= Math.min(far, long)) return [(b.x - a.x) / (l || 1), (b.z - a.z) / (l || 1)]
  }
  return [1, 0]
}

/** Still water of so many cells in three rounds run together, an islet in it if `islet` is over 0; null: no room `near` … `far` from the green. */
export function lake(d: Draft, cells: number, islet: number, near: number, far: number): (Cell & { r: number }) | null {
  const { sizeX, rng } = d
  const r = Math.sqrt(cells / Math.PI)
  const [sea, raised, kept, wet] = [fromSea(d), fromRaised(d), fromKept(d), fromWater(d)]
  const at = pickCell(d, 900, (i, x, z) => {
    if (d.tier[i] !== 0) return -Infinity
    const room = Math.min(sea[i]! - 1, raised[i]!, kept[i]!, wet[i]! - 2)
    const from = Math.hypot(x - d.green.x, z - d.green.z)
    if (room < r * 1.22 + 1.5 || from < near || from > far) return -Infinity
    return Math.min(room, r * 1.7) / r + rng() * 0.5
  })
  if (!at) return null
  const turn = rng() * Math.PI * 2
  const lobes = [0, 1, 2].map((n) => {
    const a = turn + n * 2.1 + rng() * 0.5
    return { x: at.x + Math.cos(a) * r * 0.42, z: at.z + Math.sin(a) * r * 0.42, r: r * (0.62 + rng() * 0.2) }
  })
  const rough = d.noise('banks')
  const reach: Array<{ i: number; f: number }> = []
  disc(d, at.x, at.z, r * 1.5, (i) => {
    const [x, z] = [i % sizeX, Math.floor(i / sizeX)]
    if (!d.land[i] || d.tier[i] !== 0 || d.keep[i] || d.water[i]) return
    const f = lobes.reduce((m, l) => smin(m, Math.hypot(x - l.x, z - l.z) - l.r, 5), Infinity)
    reach.push({ i, f: f + rough(x * 0.13, z * 0.13) * Math.min(1.3, r * 0.2) })
  })
  // the nearest cells, as many as it is to have
  reach.sort((a, b) => a.f - b.f || a.i - b.i)
  const round = Math.round(Math.PI * islet * islet)
  for (const { i } of reach.slice(0, cells + round)) d.water[i] = WATER_POND
  if (islet > 0) {
    const a = turn + 1
    disc(d, at.x + Math.cos(a) * r * 0.18, at.z + Math.sin(a) * r * 0.18, islet, (i) => void (d.water[i] = 0))
  }
  return { ...at, r }
}

/** A river that starts at the shore of a lake nearest to the sea. */
export function outlet(d: Draft, l: Cell & { r: number }): boolean {
  return river(d, l, l.r + 5)
}

/** A spring on the ground, for a river that has no hill to come from. */
export function lowSpring(d: Draft): Cell | null {
  const [sea, raised, kept, wet] = [fromSea(d), fromRaised(d), fromKept(d), fromWater(d)]
  return pickCell(d, 500, (i) => {
    if (d.tier[i] !== 0 || raised[i]! < 5 || kept[i]! < 8 || wet[i]! < 14 || sea[i]! < 14 * d.k) return -Infinity
    return Math.min(sea[i]!, 30) / 30 + d.rng() * 0.4
  })
}

/** How far the top of a hill is from its cliffs: is there a hill for a spring this wide at all? */
export const widestHill = (d: Draft) => fromLow(d).reduce((a, b, i) => (d.stacks[i] ? a : Math.max(a, b)), 0)
