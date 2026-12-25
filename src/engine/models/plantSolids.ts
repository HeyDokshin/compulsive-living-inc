/** What is round on a plant and what it grows from (pure; tests in tests/engine/models/plant-mesh.test.ts): fruit and roots by their profile, a heap of loose earth. */
import type { z } from 'zod'
import type { FruitSchema, MoundSchema } from './plantMesh'
import { add, cross, unit, type P3 } from './solid'

/** Adds a corner; `with`: the other colour in it and how much of that (0…1). Returns its index. */
export type PlantCorner = (key: string, at: P3, normal: P3, tone: number, over?: { key: string; share: number }) => number
export type PlantTriangle = (a: number, b: number, c: number) => void

/** A steady −1…1 from two numbers. */
export function sway(a: number, b: number): number {
  const n = Math.sin(a * 12.9898 + b * 78.233 + 0.5) * 43758.5453
  return (n - Math.floor(n)) * 2 - 1
}
/** The same between whole numbers, smoothly. */
function rolling(x: number, z: number): number {
  const [i, k] = [Math.floor(x), Math.floor(z)]
  const [u, v] = [x - i, z - k].map((t) => t * t * (3 - 2 * t)) as [number, number]
  const row = (n: number) => sway(i, n) * (1 - u) + sway(i + 1, n) * u
  return row(k) * (1 - v) + row(k + 1) * v
}
const smooth = (from: number, to: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)))
  return t * t * (3 - 2 * t)
}

/** How much darker the bottom of a groove is, and how far round a seed is from the last (radians: they never line up). */
const GROOVE_SHADE = 0.34
const GOLDEN = 2.39996
/** Under this fineness what is tiny is left out. */
const COARSE = 0.75
/** Under this one it is so far away that a rib is one edge. */
const FAINT = 0.5

export function fruit(f: z.infer<typeof FruitSchema>, fine: number, corner: PlantCorner, triangle: PlantTriangle): void {
  const n = f.profile.length - 1
  const axis = unit(f.along)
  const x: P3 = unit(cross(Math.abs(axis[0]) > 0.9 ? [0, 0, 1] : [1, 0, 0], axis))
  const z: P3 = cross(axis, x)
  const { ribs } = f
  const grains = fine < COARSE ? undefined : f.grains
  /** The profile's curve at `t` (0…1): its radius and how far along. */
  const line = (t: number, k: 0 | 1) => {
    const at = Math.min(n - 1e-6, Math.max(0, t * n))
    const i = Math.floor(at)
    const u = at - i
    const p = (j: number) => f.profile[Math.min(n, Math.max(0, j))]![k]
    const [a, b, c, d] = [p(i - 1), p(i), p(i + 1), p(i + 2)]
    return b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)))
  }
  const groove = (a: number) => (ribs ? 1 - Math.abs(Math.sin((a * ribs.count) / 2)) ** 0.7 : 0)
  const grain = (t: number, a: number) => (grains ? (Math.abs(Math.sin(t * Math.PI * grains.rows)) * Math.abs(Math.sin((a * grains.around) / 2))) ** 0.6 : 0)
  const point = (t: number, a: number): P3 => {
    const wide = Math.max(0, line(t, 0))
    const up = line(t, 1)
    const uneven = f.lumpy ? 1 + f.lumpy * rolling(Math.cos(a) * 1.7 + 9, Math.sin(a) * 1.7 + t * 3) : 1
    const r = wide * uneven * (1 - (ribs?.depth ?? 0) * groove(a)) + (grains?.high ?? 0) * grain(t, a) * Math.min(1, wide)
    const [c, s] = [Math.cos(a) * r * f.oval[0], Math.sin(a) * r * f.oval[1]]
    return add(add(add(f.at, axis, up), x, c), z, s)
  }
  const normalAt = (t: number, a: number): P3 => {
    if (t < 1e-3 || t > 1 - 1e-3) return t < 0.5 ? [-axis[0], -axis[1], -axis[2]] : axis
    const e = 0.012
    const along = add(point(Math.min(1, t + e), a), point(Math.max(0, t - e), a), -1)
    const round = add(point(t, a + e), point(t, a - e), -1)
    return unit(cross(round, along))
  }
  const streak = (t: number, a: number) =>
    f.streaks ? smooth(-0.15, 0.3, Math.cos(a * f.streaks.count) - 0.12 + 0.6 * rolling(a * 4, t * 11)) * (1 - (2 * t - 1) ** 6) : 0
  const sides = grains
    ? grains.around * 2
    : ribs
      ? ribs.count * (fine < FAINT ? 1 : fine < COARSE || ribs.count > 7 ? 2 : 3)
      : Math.max(5, Math.round(f.sides * fine))
  const rows = grains ? grains.rows * 2 : Math.max(3, Math.round(f.rows * fine))
  const ring = (k: number) => {
    const t = k / rows
    const over = f.over ? smooth(f.over.from, f.over.to, t) : 0
    return Array.from({ length: k === 0 || k === rows ? 1 : sides }, (_, i) => {
      const a = (i / sides) * Math.PI * 2
      const deep = Math.max(ribs ? groove(a) : 0, grains ? 1 - grain(t, a) : 0)
      const tone = (f.tone[0] + (f.tone[1] - f.tone[0]) * t) * (1 - GROOVE_SHADE * deep)
      const other = f.streaks ? { key: f.streaks.key, share: streak(t, a) } : f.over ? { key: f.over.key, share: over } : undefined
      return corner(f.key, point(t, a), normalAt(t, a), tone, other)
    })
  }
  let before = ring(0)
  for (let k = 1; k <= rows; k++) {
    const next = ring(k)
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides
      if (before.length > 1) triangle(before[i]!, before[j]!, next[i % next.length]!)
      if (next.length > 1) triangle(before[j % before.length]!, next[j]!, next[i]!)
    }
    before = next
  }
  if (!f.seeds || fine < COARSE) return
  for (let i = 0; i < f.seeds.count; i++) {
    const t = 0.14 + (0.76 * (i + 0.5)) / f.seeds.count
    const a = i * GOLDEN
    const m = normalAt(t, a)
    const at = add(point(t, a), m, 0.025)
    const side = unit(cross(axis, m))
    const up = cross(m, side)
    const [a0, a1, a2, a3] = ([[up, 1], [side, 0.62], [up, -1], [side, -0.62]] as const).map(([d, k]) => corner(f.seeds!.key, add(at, d, k * f.seeds!.size), m, 1)) // prettier-ignore
    triangle(a0!, a2!, a1!)
    triangle(a0!, a3!, a2!)
  }
}

/** How high a heap is at (x, z) from its middle. */
export type Lie = (x: number, z: number) => number

/** How far its edge goes down into the ground (voxels): the lawn is not level. */
const ROOTED = 0.7

export function mound(m: z.infer<typeof MoundSchema>, fine: number, corner: PlantCorner, triangle: PlantTriangle): Lie {
  const sides = Math.max(8, Math.round(22 * fine))
  const rings = fine < COARSE ? [0, 0.5, 0.82, 1] : [0, 0.28, 0.5, 0.7, 0.86, 1]
  const [mx, my, mz] = m.at
  const edge = (a: number) => m.r * (1 + 0.1 * m.lumps * rolling(Math.cos(a) * 1.6 + 20, Math.sin(a) * 1.6))
  const high = (x: number, z: number): number => {
    const far = Math.min(1, Math.hypot(x, z) / edge(Math.atan2(z, x)))
    const lumps = 0.34 * rolling(x * 0.62 + 3, z * 0.62) + 0.2 * rolling(x * 1.35, z * 1.35 + 7)
    return my + (m.high + ROOTED) * (1 - far ** 2.4) - ROOTED + m.high * m.lumps * lumps * (1 - far ** 4)
  }
  const put = (x: number, z: number, y = high(x, z)) => {
    const e = 0.3
    const normal = unit([high(x - e, z) - high(x + e, z), 2 * e, high(x, z - e) - high(x, z + e)])
    // (a hollow is damp and dark, the crumbs on top are dry)
    const dip = (high(x - 0.8, z) + high(x + 0.8, z) + high(x, z - 0.8) + high(x, z + 0.8)) / 4 - y
    return corner(m.key, [mx + x, y, mz + z], normal, Math.min(1.14, Math.max(0.72, 0.98 - dip * 0.8)))
  }
  let before = [put(0, 0)]
  rings.slice(1).forEach((far, k) => {
    const next = Array.from({ length: sides }, (_, i) => {
      const a = ((i + (k % 2) * 0.5) / sides) * Math.PI * 2
      const r = edge(a) * far
      return put(Math.cos(a) * r, Math.sin(a) * r)
    })
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides
      if (before.length === 1) triangle(before[0]!, next[j]!, next[i]!)
      else if (k % 2) {
        triangle(before[i]!, before[j]!, next[i]!)
        triangle(before[j]!, next[j]!, next[i]!)
      } else {
        triangle(before[i]!, next[j]!, next[i]!)
        triangle(before[i]!, before[j]!, next[j]!)
      }
    }
    before = next
  })
  return high
}

/** The crumbs about a heap that lies so. */
export function crumbs(m: z.infer<typeof MoundSchema>, high: Lie, fine: number, corner: PlantCorner, triangle: PlantTriangle): void {
  if (fine < COARSE) return
  const [mx, my, mz] = m.at
  for (let i = 0; i < m.clods; i++) {
    const a = i * GOLDEN + 0.8
    const r = m.r * (0.62 + 0.5 * Math.abs(sway(i, 3)))
    const [x, z] = [Math.cos(a) * r, Math.sin(a) * r]
    const size = m.high * (0.2 + 0.16 * Math.abs(sway(i, 5)))
    clod([mx + x, Math.max(my, high(x, z)) + size * 0.25, mz + z], size, i, m.key, corner, triangle)
  }
}

/** A crumb of earth: a ball nobody made round. */
function clod(at: P3, size: number, n: number, key: string, corner: PlantCorner, triangle: PlantTriangle): void {
  const [rows, sides] = [3, 5]
  let before: number[] = []
  for (let k = 0; k <= rows; k++) {
    const down = (k / rows) * Math.PI
    const next = Array.from({ length: k === 0 || k === rows ? 1 : sides }, (_, i) => {
      const a = (i / sides) * Math.PI * 2 + n
      const m: P3 = [Math.sin(down) * Math.cos(a), Math.cos(down), Math.sin(down) * Math.sin(a)]
      const r = size * (1 + 0.24 * sway(i + k * 7, n))
      return corner(key, add(at, [m[0] * 1.2, m[1] * 0.85, m[2]], r), m, 1.05 - 0.2 * (k / rows))
    })
    const seams = k > 0 ? sides : 0
    for (let i = 0; i < seams; i++) {
      const j = (i + 1) % sides
      if (before.length > 1) triangle(before[i]!, before[j]!, next[i % next.length]!)
      if (next.length > 1) triangle(before[j % before.length]!, next[j]!, next[i]!)
    }
    before = next
  }
}
