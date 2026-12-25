/**
 * Things of stretched cloth (pure, no three.js): sheets hung between four corners, sagging and rippling, sewn from
 * strips, and the poles, ropes and pegs that hold them. Tents and awnings look like cloth this way, which voxels
 * can't do. Coordinates are the model's voxels, as everywhere in models.
 */
import { z } from 'zod'
import { HARD_SURFACES } from '../render/hardSurfaces'
import { add, cross, length, mix, unit, type P3 } from './solid'
import type { GeometryData } from './voxelModel'

const Point = z.tuple([z.number(), z.number(), z.number()])

/** A sheet hung between four corners. */
export const SheetFields = {
  /** Palette characters of its strips, side by side from the first corner to the second. */
  strips: z.string().min(1),
  /** Top left, top right, bottom right, bottom left, seen from outside. Two alike: a triangle. */
  corners: z.tuple([Point, Point, Point, Point]),
  /** How far its middle hangs (voxels). */
  sag: Point.default([0, 0, 0]),
  /** Ripples: how many across, how deep at the hem (voxels), a shift of the first (turns). */
  folds: z
    .object({ count: z.number().min(0).max(40), depth: z.number().min(0).max(6), shift: z.number().default(0) })
    .default({ count: 0, depth: 0, shift: 0 }),
  /** How far the hem hangs down in scallops, one to a strip (voxels). */
  scallop: z.number().min(0).max(8).default(0),
  /** How far each corner has curled up towards who looks at it (voxels; in the order of `corners`). */
  curl: z.tuple([z.number(), z.number(), z.number(), z.number()]).default([0, 0, 0, 0]),
  thickness: z.number().min(0.05).max(2).default(0.3),
  /** Rows from top to bottom. */
  rows: z.number().int().min(1).max(32).default(10),
}
const SheetSchema = z.object(SheetFields)
export type SheetDef = z.infer<typeof SheetSchema>

export const CanvasSchema = z.object({
  sheets: z.array(SheetSchema).default([]),
  rods: z
    .array(
      z.object({
        key: z.string().length(1),
        from: Point,
        to: Point,
        /** Radius (voxels) at its start and end. */
        radius: z.union([z.number().positive(), z.tuple([z.number().positive(), z.number().positive()])]),
        rope: z.boolean().default(false),
        sides: z.number().int().min(4).max(16).default(10),
      }),
    )
    .default([]),
})
export type Canvas = z.infer<typeof CanvasSchema>

/** Where along a strip its columns stand: close together by its seams. */
const COLUMNS = [0, 0.07, 0.3, 0.5, 0.7, 0.93, 1]
/** The same from inside, where nobody looks for stitches. */
const INSIDE = [0, 0.3, 0.5, 0.7, 1]
/** Both, seen from far away. */
const FAR = [0, 0.5, 1]

/** How far from its corner a sheet curls (a share of its width and its height added up). */
const CURL = 0.6

/**
 * A corner of a sheet: where, its normal, its palette character, how near a seam, and where it is on the flat sheet;
 * `share`, on its outside: how far across and down it is (0…1).
 */
export type SheetCorner = (p: P3, n: P3, key: string, seam: number, at: P3, side: P3, share?: readonly [number, number]) => number

/** One sheet, handed over corner by corner and triangle by triangle. `coarse`: as it is seen from far away. */
export function buildSheet(s: SheetDef, vertex: SheetCorner, tri: (a: number, b: number, c: number) => void, coarse = false): void {
  const [a, b, c, d] = s.corners
  const across = Math.max(length(add(b, a, -1)), length(add(c, d, -1)))
  const down = Math.max(length(add(d, a, -1)), length(add(c, b, -1)))
  const out0 = unit(cross(add(c, a, -1), add(b, d, -1)))
  const n = s.strips.length
  const curls = s.curl.some((c) => c !== 0)
  /** How far a spot has curled up with the corner it is by. */
  const curl = (u: number, v: number) =>
    curls ? [u + v, 1 - u + v, 2 - u - v, u + 1 - v].reduce((sum, far, i) => sum + s.curl[i]! * Math.max(0, 1 - far / CURL) ** 2, 0) : 0
  /** The sheet's middle at (u, v): v from its top to its hem. */
  const at = (u: number, v: number): P3 => {
    const drop = s.scallop ? 1 + ((s.scallop * Math.sin(Math.PI * ((u * n) % 1 || 0))) / down) * v : 1
    const p = mix(mix(a, b, u), mix(d, c, u), v * drop)
    const hang = 4 * v * (1 - v) * (0.55 + 0.45 * Math.sin(Math.PI * u))
    const ripple = s.folds.depth * Math.sin(2 * Math.PI * (u * s.folds.count + s.folds.shift + 0.06 * Math.sin(v * 5))) * v ** 1.4
    return add(add(p, s.sag, hang), out0, ripple + curl(u, v))
  }
  const normalAt = (u: number, v: number): P3 => {
    const e = 1e-3
    // (just inside: a triangle's tip has no width of its own)
    const [x, y] = [Math.min(1 - e, Math.max(e, u)), Math.min(1 - e, Math.max(0.02, v))]
    const across2 = add(at(x + e, y), at(x - e, y), -1)
    const down2 = add(at(x, y + e), at(x, y - e), -1)
    const m = unit(cross(down2, across2))
    return m[0] * out0[0] + m[1] * out0[1] + m[2] * out0[2] < 0 ? [-m[0], -m[1], -m[2]] : m
  }
  for (const side of [1, -1]) {
    const columns = coarse ? FAR : side > 0 ? COLUMNS : INSIDE
    for (let i = 0; i < n; i++) {
      const key = s.strips[i]!
      const rows: number[][] = []
      for (let r = 0; r <= s.rows; r++) {
        const v = r / s.rows
        rows.push(
          columns.map((t) => {
            // (never quite on the seam: a scallop starts anew there)
            const u = (i + Math.min(1 - 1e-6, t)) / n
            const m = normalAt(u, v)
            const edge = side > 0 && ((t === 0 && i > 0) || (t === 1 && i < n - 1)) ? 1 : 0
            const share = side > 0 ? ([u, v] as const) : undefined
            return vertex(
              add(at(u, v), m, (side * s.thickness) / 2),
              [m[0] * side, m[1] * side, m[2] * side],
              key,
              edge,
              [u * across, v * down, 0],
              [0, 0, 1],
              share,
            )
          }),
        )
      }
      for (let r = 0; r < s.rows; r++)
        for (let k = 0; k + 1 < columns.length; k++) {
          const [p, q, x, y] = [rows[r]![k]!, rows[r]![k + 1]!, rows[r + 1]![k + 1]!, rows[r + 1]![k]!]
          if (side > 0) {
            tri(p, y, x)
            tri(p, x, q)
          } else {
            tri(p, x, y)
            tri(p, q, x)
          }
        }
    }
  }
  // the rim round it
  const rim = (points: Array<readonly [number, number]>) => {
    for (let i = 0; i + 1 < points.length; i++) {
      const [p, q] = [points[i]!, points[i + 1]!]
      const key = s.strips[Math.min(n - 1, Math.floor(((p[0] + q[0]) / 2) * n))]!
      const [np, nq] = [normalAt(...p), normalAt(...q)]
      const along = add(at(...q), at(...p), -1)
      if (length(along) < 1e-6) continue
      const m = unit(cross(along, np))
      const e = s.thickness / 2
      const quad = [add(at(...p), np, e), add(at(...q), nq, e), add(at(...q), nq, -e), add(at(...p), np, -e)].map((w) =>
        vertex(w, m, key, 0, [p[0] * across, p[1] * down, 0], [0, 0, 1]),
      )
      tri(quad[0]!, quad[2]!, quad[1]!)
      tri(quad[0]!, quad[3]!, quad[2]!)
    }
  }
  const steps = Array.from({ length: n }, (_, i) => (coarse ? FAR : COLUMNS).map((t) => (i + Math.min(1 - 1e-6, t)) / n)).flat()
  const levels = Array.from({ length: s.rows + 1 }, (_, r) => r / s.rows)
  rim(levels.map((v) => [0, v] as const))
  rim(steps.map((u) => [u, 1] as const))
  rim([...levels].reverse().map((v) => [1 - 1e-6, v] as const))
  rim([...steps].reverse().map((u) => [u, 0] as const))
}

/** Build it, positions relative to `pivot`; `chars` are the palette's characters in order. */
export function buildCanvas(def: Canvas, chars: readonly string[], pivot: P3): GeometryData {
  const flat: number[] = []
  const flatNormal: number[] = []
  const kind: number[] = []
  const seam: number[] = []
  const out: GeometryData = { position: [], normal: [], colorIndex: [], index: [], kind, seam, own: { at: flat, normal: flatNormal } }
  const vertex = (p: P3, n: P3, color: number, k: number, s: number, at: P3, side: P3) => {
    out.position.push(p[0] - pivot[0], p[1] - pivot[1], p[2] - pivot[2])
    out.normal.push(...n)
    out.colorIndex.push(color)
    kind.push(k)
    seam.push(s)
    flat.push(...at)
    flatNormal.push(...side)
    return out.position.length / 3 - 1
  }
  const colorOf = (key: string) => chars.indexOf(key) + 1
  const cloth: SheetCorner = (p, n, key, edge, at, side) => vertex(p, n, colorOf(key), HARD_SURFACES.cloth, edge, at, side)
  for (const s of def.sheets) buildSheet(s, cloth, (a, b, c) => void out.index.push(a, b, c))

  for (const r of def.rods) {
    const dir = add(r.to, r.from, -1)
    const long = length(dir)
    const w = unit(dir)
    const u = unit(cross(w, Math.abs(w[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]))
    const v = cross(w, u)
    const [r0, r1] = typeof r.radius === 'number' ? [r.radius, r.radius] : r.radius
    const color = colorOf(r.key)
    const k = r.rope ? HARD_SURFACES.cloth : HARD_SURFACES['wood-x']
    // round ends: the last two rings close in
    const rings = [
      [-0.35, 0.55],
      [0, 1],
      [1, 1],
      [1.35, 0.55],
    ] as const
    const made = rings.map(([t, wide]) => {
      const l = t <= 0 ? t * r0 : t >= 1 ? long + (t - 1) * r1 : t * long
      const radius = (t <= 0 ? r0 : r1) * wide
      return Array.from({ length: r.sides + 1 }, (_, i) => {
        const a = (i / r.sides) * Math.PI * 2
        const m = add([u[0] * Math.cos(a), u[1] * Math.cos(a), u[2] * Math.cos(a)], v, Math.sin(a))
        const lean = t < 0 ? -0.8 : t > 1 ? 0.8 : 0
        return vertex(
          add(add(r.from, w, l), m, radius),
          unit(add(m, w, lean)),
          color,
          k,
          0,
          [l, Math.cos(a) * radius, Math.sin(a) * radius],
          unit([lean, Math.cos(a), Math.sin(a)]),
        )
      })
    })
    for (let i = 0; i + 1 < made.length; i++)
      for (let s = 0; s < r.sides; s++) {
        const [p, q, x, y] = [made[i]![s]!, made[i]![s + 1]!, made[i + 1]![s + 1]!, made[i + 1]![s]!]
        out.index.push(p, q, x, p, x, y)
      }
    for (const [ring, face] of [
      [made[0]!, -1],
      [made[3]!, 1],
    ] as const) {
      const l = face < 0 ? -0.35 * r0 : long + 0.35 * r1
      const m: P3 = [w[0] * face, w[1] * face, w[2] * face]
      const middle = vertex(add(r.from, w, l), m, color, k, 0, [l, 0, 0], [face, 0, 0])
      for (let s = 0; s < r.sides; s++) out.index.push(middle, ...(face < 0 ? [ring[s + 1]!, ring[s]!] : [ring[s]!, ring[s + 1]!]))
    }
  }
  return out
}
