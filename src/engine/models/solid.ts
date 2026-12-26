/**
 * The ground the shapes of made things stand on (pure, no three.js): corners and triangles gathered under a moving
 * frame, lines with their corners rounded, flat outlines cut into triangles. See made.ts.
 */
import type { GeometryData } from './voxelModel'

export type P3 = readonly [number, number, number]
export type P2 = readonly [number, number]

export const add = (a: P3, b: P3, k = 1): P3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]
export const mix = (a: P3, b: P3, t: number): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
export const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const dot = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const length = (a: P3) => Math.hypot(a[0], a[1], a[2])
export const unit = (a: P3): P3 => {
  const l = length(a) || 1
  return [a[0] / l, a[1] / l, a[2] / l]
}

/** A place and three directions: a shape's own x, y, z in the thing's space. */
export interface Frame {
  at: P3
  x: P3
  y: P3
  z: P3
}
export const WORLD: Frame = { at: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }

export const turned = (f: Frame, p: P3): P3 => add(add([f.x[0] * p[0], f.x[1] * p[0], f.x[2] * p[0]], f.y, p[1]), f.z, p[2])
export const placed = (f: Frame, p: P3): P3 => add(f.at, turned(f, p))
/** `inner` as it stands in `outer`. */
export const within = (outer: Frame, inner: Frame): Frame => ({
  at: placed(outer, inner.at),
  x: turned(outer, inner.x),
  y: turned(outer, inner.y),
  z: turned(outer, inner.z),
})

const RAD = Math.PI / 180
/** A frame at `at` turned by degrees round x, then round its own y, then round its own z. */
export function frameAt(at: P3, turn: P3 = [0, 0, 0]): Frame {
  const [a, b, c] = [turn[0] * RAD, turn[1] * RAD, turn[2] * RAD]
  const [ca, sa, cb, sb, cc, sc] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b), Math.cos(c), Math.sin(c)]
  return {
    at,
    x: [cb * cc, ca * sc + sa * sb * cc, sa * sc - ca * sb * cc],
    y: [-cb * sc, ca * cc - sa * sb * sc, sa * cc + ca * sb * sc],
    z: [sb, -sa * cb, ca * cb],
  }
}

/** A frame at `at` whose x runs along `way`: z lies level across it, y looks up as far as it can (for an upright one z is the thing's x, y its z). */
export function frameAlong(at: P3, way: P3, roll = 0): Frame {
  const x = unit(way)
  const z0 = Math.abs(x[1]) > 0.98 ? unit(add([1, 0, 0], x, -x[0])) : unit(cross(x, [0, 1, 0]))
  const y0 = cross(z0, x)
  if (!roll) return { at, x, y: y0, z: z0 }
  const [c, s] = [Math.cos(roll * RAD), Math.sin(roll * RAD)]
  return { at, x, y: add([y0[0] * c, y0[1] * c, y0[2] * c], z0, s), z: add([z0[0] * c, z0[1] * c, z0[2] * c], y0, -s) }
}

/** Numbers that look like chance and are the same every time: 0…1 by a shape's number and what is asked of it. */
export function chance(seed: number, n: number): number {
  let h = Math.imul(seed + 1, 0x9e3779b1) ^ Math.imul(n + 1, 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d)
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39)
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296
}

/** What a corner is besides its place and its normal; what is not said stays as it was set last. */
export interface Corner {
  /** Where it is on its own piece, and its normal there: what the surface is drawn by (x along the grain). */
  own: P3
  side: P3
  seam?: number
  /** How worn an edge it is (0…1); left out: told by how the normal turns between two faces. */
  edge?: number
  /** Where it is on its picture (pixels of the shared picture) and how much of that shows. */
  face?: P3
  /** Another colour in it (its number among the palette's), and how much of that (0…1). */
  over?: readonly [color: number, share: number]
}

export interface SolidData extends GeometryData {
  kind: number[]
  /** Two a corner: the seam, and the edge (over 0.75: told by the normal, else twice it is how worn). */
  seam: number[]
  own: { at: number[]; normal: number[] }
  /** How much lighter or darker than its colour (1: as it is). */
  tone: number[]
  /** Pictures, three a corner (see `Corner.face`); empty where the thing has none. */
  face: number[]
}

const BY_NORMAL = 1

export class Solid {
  readonly data: SolidData = { position: [], normal: [], colorIndex: [], index: [], kind: [], seam: [], own: { at: [], normal: [] }, tone: [], face: [] }
  frame: Frame = WORLD
  color = 0
  kind = 0
  tone = 1
  /** Moves the pattern of the surface: no two boards have the same grain. */
  shift: P3 = [0, 0, 0]
  /** Pictures are kept from the first corner that has one. */
  private pictured = false
  /** Second colours likewise. */
  private blend: GeometryData['blend']

  corner(p: P3, n: P3, c: Corner): number {
    const d = this.data
    const at = placed(this.frame, p)
    const m = turned(this.frame, n)
    d.position.push(at[0], at[1], at[2])
    d.normal.push(m[0], m[1], m[2])
    d.colorIndex.push(this.color)
    d.kind.push(this.kind)
    d.seam.push(c.seam ?? 0, c.edge === undefined ? BY_NORMAL : Math.min(1, c.edge) / 2)
    d.own.at.push(c.own[0] + this.shift[0], c.own[1] + this.shift[1], c.own[2] + this.shift[2])
    d.own.normal.push(c.side[0], c.side[1], c.side[2])
    d.tone.push(this.tone)
    if (c.face && !this.pictured) {
      this.pictured = true
      d.face = Array.from({ length: (d.kind.length - 1) * 3 }, () => 0)
    }
    if (this.pictured) d.face.push(...(c.face ?? [0, 0, 0]))
    if (c.over && !this.blend) {
      const none = () => Array.from({ length: d.kind.length - 1 }, () => 0)
      this.blend = d.blend = { with: none(), share: none() }
    }
    if (this.blend) {
      this.blend.with.push(c.over?.[0] ?? 0)
      this.blend.share.push(c.over?.[1] ?? 0)
    }
    return d.kind.length - 1
  }

  /** A triangle, whichever way round: it faces where its corners do. Nothing for one of no width. */
  tri(a: number, b: number, c: number): void {
    const { position: p, normal: n, index } = this.data
    const at = (i: number): P3 => [p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!]
    const o = at(a)
    const m = cross(add(at(b), o, -1), add(at(c), o, -1))
    if (length(m) < 1e-7) return
    let facing = 0
    for (const i of [a, b, c]) facing += m[0] * n[i * 3]! + m[1] * n[i * 3 + 1]! + m[2] * n[i * 3 + 2]!
    if (facing < 0) index.push(a, c, b)
    else index.push(a, b, c)
  }

  /** a and b on one line of corners, d and c beside them on the next. */
  quad(a: number, b: number, c: number, d: number): void {
    this.tri(a, b, c)
    this.tri(a, c, d)
  }

  /** Between two lines of as many corners. */
  strip(a: readonly number[], b: readonly number[], closed = false): void {
    const n = a.length
    for (let i = 0; i + (closed ? 0 : 1) < n; i++) this.quad(a[i]!, a[(i + 1) % n]!, b[(i + 1) % n]!, b[i]!)
  }
}

/** A point of a line with rounded corners: where, which way it faces, and how worn an edge it is. */
export interface LinePoint {
  at: P2
  normal: P2
  edge: number
}

/** Two pieces of a line that turn less than this into one another are one smooth curve. */
const SMOOTH = Math.cos(40 * RAD)

/**
 * A line in a plane, facing to the right of the way it runs (one that goes up faces +x), its sharp corners rounded off
 * by `edge` and its gentle ones smoothed over. `fine`: a rounded corner has a point in its middle too.
 */
export function rounded(line: readonly P2[], edge: number, closed: boolean, fine: boolean): LinePoint[] {
  const pts = line.filter((p, i) => i === 0 || Math.hypot(p[0] - line[i - 1]![0], p[1] - line[i - 1]![1]) > 1e-5)
  if (closed && pts.length > 1 && Math.hypot(pts[0]![0] - pts.at(-1)![0], pts[0]![1] - pts.at(-1)![1]) < 1e-5) pts.pop()
  const n = pts.length
  const way = (i: number): { to: P2; long: number } => {
    const a = pts[(i + n) % n]!
    const b = pts[(i + 1) % n]!
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
    return { to: [(b[0] - a[0]) / long, (b[1] - a[1]) / long], long }
  }
  const facing = (to: P2): P2 => [to[1], -to[0]]
  const out: LinePoint[] = []
  for (let i = 0; i < n; i++) {
    const p = pts[i]!
    const before = closed || i > 0 ? way(i - 1) : null
    const after = closed || i < n - 1 ? way(i) : null
    if (!before || !after) {
      out.push({ at: p, normal: facing((before ?? after)!.to), edge: 0 })
      continue
    }
    const [na, nb] = [facing(before.to), facing(after.to)]
    const middle = unit([na[0] + nb[0], na[1] + nb[1], 0])
    const same = na[0] * nb[0] + na[1] * nb[1]
    if (same > SMOOTH || edge <= 0) {
      out.push({ at: p, normal: [middle[0], middle[1]], edge: 0 })
      continue
    }
    // (a corner bent inward gathers no wear)
    const out2 = before.to[0] * after.to[1] - before.to[1] * after.to[0] > 0 ? 1 : 0
    const cut = Math.min(edge, before.long * 0.45, after.long * 0.45)
    const a: P2 = [p[0] - before.to[0] * cut, p[1] - before.to[1] * cut]
    const b: P2 = [p[0] + after.to[0] * cut, p[1] + after.to[1] * cut]
    out.push({ at: a, normal: na, edge: 0 })
    if (fine) out.push({ at: [(a[0] + b[0]) / 4 + p[0] / 2, (a[1] + b[1]) / 4 + p[1] / 2], normal: [middle[0], middle[1]], edge: out2 })
    out.push({ at: b, normal: nb, edge: 0 })
  }
  return out
}

/** More points on a smooth curve through these (Catmull–Rom), `steps` to a piece. */
export function curved<T extends readonly number[]>(points: readonly T[], steps: number, closed = false): T[] {
  const n = points.length
  if (n < 3 || steps < 2) return [...points]
  const at = (i: number) => (closed ? points[(i + n) % n]! : points[Math.min(n - 1, Math.max(0, i))]!)
  const out: T[] = []
  const last = closed ? n : n - 1
  for (let i = 0; i < last; i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)]
    for (let s = 0; s < steps; s++) {
      const t = s / steps
      out.push(
        b.map(
          (v, k) => 0.5 * (2 * v + (c[k]! - a[k]!) * t + (2 * a[k]! - 5 * v + 4 * c[k]! - d[k]!) * t * t + (3 * v - a[k]! - 3 * c[k]! + d[k]!) * t * t * t),
        ) as unknown as T,
      )
    }
  }
  if (!closed) out.push(points[n - 1]!)
  return out
}

/** Triangles (indices of its points) filling a flat outline that runs counterclockwise. */
export function filled(outline: readonly P2[]): Array<[number, number, number]> {
  const left = outline.map((_, i) => i)
  const out: Array<[number, number, number]> = []
  const turn = (a: P2, b: P2, c: P2) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
  while (left.length > 3) {
    const n = left.length
    // the ear that is widest: thin ones would lie across the whole of it
    let best = -1
    let score = -Infinity
    for (let i = 0; i < n; i++) {
      const [ia, ib, ic] = [left[(i + n - 1) % n]!, left[i]!, left[(i + 1) % n]!]
      const [a, b, c] = [outline[ia]!, outline[ib]!, outline[ic]!]
      const wide = turn(a, b, c)
      if (wide <= 0) continue
      if (left.some((k) => k !== ia && k !== ib && k !== ic && turn(a, b, outline[k]!) >= 0 && turn(b, c, outline[k]!) >= 0 && turn(c, a, outline[k]!) >= 0))
        continue
      const s = -Math.hypot(a[0] - c[0], a[1] - c[1])
      if (s > score) [best, score] = [i, s]
    }
    if (best < 0) best = 0 // (nothing but a line is left)
    out.push([left[(best + n - 1) % n]!, left[best]!, left[(best + 1) % n]!])
    left.splice(best, 1)
  }
  if (left.length === 3) out.push([left[0]!, left[1]!, left[2]!])
  return out
}
