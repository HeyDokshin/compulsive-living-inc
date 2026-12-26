/**
 * Sheets a fish is made of (pure, no three.js): rows of points between which triangles are stretched, cut along the edges
 * of what is painted on them. Neighbours cut an edge they share at the same place, so nothing gapes.
 */
import type { Spot } from './fishPaint'
import type { InsectGeometry } from './insect'

export type P3 = readonly [number, number, number]
export const add = (a: P3, b: P3, k = 1): P3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]
export const dot = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const unit = (a: P3): P3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1
  return [a[0] / l, a[1] / l, a[2] / l]
}
export const mix = (a: P3, b: P3, t: number): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]

/** A point of a sheet: where, how it faces, where it is on what it is of, how light, and how much of the two other colours is in its own. */
export interface Point extends Spot {
  p: P3
  n: P3
  tone: number
  up: number
  down: number
}

export type FishGeometry = Pick<InsectGeometry, 'position' | 'normal' | 'colorIndex' | 'index' | 'tone'> & { blend: { with: number[]; share: number[] } }

/** The colours of a sheet (numbers of the palette): its own and those it passes into. */
export interface Dye {
  own: number
  up?: number
  down?: number
}

const between = (a: Point, b: Point, t: number): Point => ({
  p: mix(a.p, b.p, t),
  n: unit(mix(a.n, b.n, t)),
  s: a.s + (b.s - a.s) * t,
  v: a.v + (b.v - a.v) * t,
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
  round: a.round + (b.round - a.round) * t,
  side: a.side,
  tone: a.tone + (b.tone - a.tone) * t,
  up: a.up + (b.up - a.up) * t,
  down: a.down + (b.down - a.down) * t,
})
/** Halvings by which the edge of a mark is found between two points. */
const HALVES = 6
/** More than there are colours in a palette. */
const COLOURS = 128

export class FishSheets {
  readonly out: FishGeometry = { position: [], normal: [], colorIndex: [], index: [], tone: [], blend: { with: [], share: [] } }

  vertex(p: P3, n: P3, color: number, tone = 1, other = 0, share = 0): number {
    const { out } = this
    out.position.push(p[0], p[1], p[2])
    out.normal.push(n[0], n[1], n[2])
    out.colorIndex.push(color)
    out.tone.push(tone)
    out.blend.with.push(other)
    out.blend.share.push(share)
    return out.colorIndex.length - 1
  }

  /** A triangle, turned the way its corners face. */
  face(a: number, b: number, c: number): void {
    const { position: q, normal: m, index } = this.out
    const e = (i: number, j: number, k: number) => q[i * 3 + k]! - q[j * 3 + k]!
    const n = cross([e(b, a, 0), e(b, a, 1), e(b, a, 2)], [e(c, a, 0), e(c, a, 1), e(c, a, 2)])
    if (dot(n, n) < 1e-12) return
    const as = [0, 1, 2].map((k) => m[a * 3 + k]! + m[b * 3 + k]! + m[c * 3 + k]!) as unknown as P3
    if (dot(n, as) >= 0) index.push(a, b, c)
    else index.push(a, c, b)
  }

  /**
   * Stretch a sheet over rows of points; `paint` tells what colour lies at a place (null: the sheet's own). `odd`: which way
   * its squares are halved. A square with an edge of something painted in it is quartered first, and those again until they
   * are a `fine`th of it (2 or 4): thin lines are not lost, however far apart the points lie.
   */
  stretch(
    rows: readonly (readonly Point[])[],
    dye: Dye,
    paint: ((at: Spot) => number | null) | null,
    odd: (row: number, i: number) => boolean,
    fine: 2 | 4 = 2,
  ): void {
    const wide = fine * (rows[0]!.length - 1) + 1
    // the points, and those between them where they are asked for
    const points = new Map<number, Point>()
    const at = (id: number): Point => {
      const [r, i] = [Math.floor(id / wide), id % wide]
      const [down, on] = [r % fine, i % fine]
      if (!down && !on) return rows[r / fine]![i / fine]!
      let p = points.get(id)
      if (!p) {
        // (halfway between the two nearest that are made before it)
        const step = on ? on & -on : (down & -down) * wide
        p = between(at(id - step), at(id + step), 0.5)
        points.set(id, p)
      }
      return p
    }
    const keys = new Map<number, number>()
    const keyAt = (id: number): number => {
      if (!paint) return 0
      let k = keys.get(id)
      if (k === undefined) keys.set(id, (k = paint(at(id)) ?? 0))
      return k
    }
    const made = new Map<number, number>()
    /** A point as a corner of this colour, once: by its number, or its edge's. */
    const put = (name: number, p: Point, key: number) => {
      const id = name * COLOURS + key
      let i = made.get(id)
      if (i === undefined) {
        const to = !key && p.up > p.down ? dye.up : dye.down
        i = this.vertex(p.p, p.n, key || dye.own, p.tone, to ?? 0, key || to === undefined ? 0 : Math.max(p.up, p.down))
        made.set(id, i)
      }
      return i
    }
    const all = wide * (fine * (rows.length - 1) + 1)
    const crossings = new Map<number, Point>()
    const cut = (a: number, b: number): { name: number; at: Point } => {
      const [from, to] = a < b ? [a, b] : [b, a]
      const name = (from + 1) * all + to
      let edge = crossings.get(name)
      if (!edge) {
        const [p, q, k] = [at(from), at(to), keyAt(from)]
        let [lo, hi] = [0, 1]
        for (let i = 0; i < HALVES; i++) {
          const mid = (lo + hi) / 2
          if ((paint!(between(p, q, mid)) ?? 0) === k) lo = mid
          else hi = mid
        }
        crossings.set(name, (edge = between(p, q, (lo + hi) / 2)))
      }
      return { name, at: edge }
    }
    const triangle = (a: number, b: number, c: number) => {
      const [ka, kb, kc] = [keyAt(a), keyAt(b), keyAt(c)]
      const own = (id: number) => put(id, at(id), keyAt(id))
      if (ka === kb && kb === kc) return this.face(own(a), own(b), own(c))
      if (ka !== kb && kb !== kc && ka !== kc) {
        const [ab, bc, ca] = [cut(a, b), cut(b, c), cut(c, a)]
        const middle = between(between(ab.at, bc.at, 0.5), ca.at, 1 / 3)
        for (const [id, one, two] of [
          [a, ca, ab],
          [b, ab, bc],
          [c, bc, ca],
        ] as const) {
          const k = keyAt(id)
          const m = this.vertex(middle.p, middle.n, k || dye.own, middle.tone)
          this.face(own(id), put(one.name, one.at, k), m)
          this.face(own(id), m, put(two.name, two.at, k))
        }
        return
      }
      // one corner is of another colour than the two others
      const [i, j, k] = ka === kb ? [c, a, b] : ka === kc ? [b, c, a] : [a, b, c]
      const [one, two] = [cut(i, j), cut(i, k)]
      const [mine, theirs] = [keyAt(i), keyAt(j)]
      this.face(own(i), put(one.name, one.at, mine), put(two.name, two.at, mine))
      const [p, q] = [put(one.name, one.at, theirs), put(two.name, two.at, theirs)]
      this.face(p, own(j), own(k))
      this.face(p, own(k), q)
    }
    const square = (a: number, step: number, flip: boolean) => {
      const [b, d] = [a + step, a + wide * step]
      const c = d + step
      if (flip) {
        triangle(a, b, d)
        triangle(b, c, d)
      } else {
        triangle(a, b, c)
        triangle(a, c, d)
      }
    }
    const plain = (a: number, size: number): boolean => {
      if (!paint) return true
      const k = keyAt(a)
      for (let y = 0; y <= size; y++) for (let x = 0; x <= size; x++) if (keyAt(a + y * wide + x) !== k) return false
      return true
    }
    const part = (a: number, size: number, flip: boolean): void => {
      if (size === 1 || plain(a, size)) return square(a, size, flip)
      const half = size / 2
      for (const from of [a, a + half, a + half * wide, a + half * wide + half]) part(from, half, flip)
    }
    for (let r = 0; r + 1 < rows.length; r++) for (let i = 0; i + 1 < rows[0]!.length; i++) part(fine * (r * wide + i), fine, odd(r, i))
  }

  /** Everything of another shape too (of the same palette). */
  take(more: InsectGeometry): void {
    const { out } = this
    const from = out.colorIndex.length
    for (const v of more.position) out.position.push(v)
    for (const v of more.normal) out.normal.push(v)
    for (const v of more.colorIndex) {
      out.colorIndex.push(v)
      out.blend.with.push(0)
      out.blend.share.push(0)
    }
    for (const v of more.tone) out.tone.push(v)
    for (const v of more.index) out.index.push(v + from)
  }
}
