/**
 * One thin living surface: a blade of grass, a leaf, a petal. It runs from its root along a curve, wide where its
 * outline says, hollow or folded across, with smooth normals; whoever builds a plant puts many of them together.
 *
 * Pure: no three.js; tested in tests/engine/models/sheet.test.ts.
 */

/** The outline: a blade narrows to a point, a leaf to both ends, a petal ends broad and round, a heart is a petal with a deep notch. */
export type SheetOutline = 'blade' | 'leaf' | 'petal' | 'heart'

export interface SheetSpec {
  /** Where its root is, and which way it grows round the upright (radians: 0 towards +x, a quarter turn towards +z). */
  x: number
  y: number
  z: number
  yaw: number
  /** How steeply it leaves the root (radians over the horizon) and how much that turns by its end (below zero: it droops). */
  rise: number
  curl: number
  length: number
  width: number
  /** How far its edges stand over its middle (a share of its half width; below zero they hang). */
  cup: number
  outline: SheetOutline
  /** Pieces along it, and across it (1 is flat, 2 has a midrib). */
  rows: number
  cols: number
}

/** A vertex: how far along (0…1) and across (−1…1) the sheet, where it is and its normal (the upper side's; unit length). Returns its index. */
export type SheetVertex = (u: number, v: number, x: number, y: number, z: number, nx: number, ny: number, nz: number) => number
export type SheetTriangle = (a: number, b: number, c: number) => void

/** Half the outline's width at `u`, as a share of the widest. */
export function outlineAt(outline: SheetOutline, u: number): number {
  if (outline === 'blade') return Math.min(1, (0.78 + 0.75 * u) * (1 - u) ** 0.72)
  if (outline === 'leaf') return Math.sin(Math.PI * Math.min(1, 0.06 + 0.94 * u) ** 0.8) ** 0.85
  const open = Math.min(1, u / 0.62)
  return (0.2 + 0.8 * open * open * (3 - 2 * open)) * (u > 0.62 ? 1 - 0.42 * ((u - 0.62) / 0.38) ** 2 : 1)
}

/** How far the end of a petal is cut back at `v` across it (a share of the length): round at the sides, notched in the middle. */
function endCut(outline: SheetOutline, v: number): number {
  if (outline === 'petal') return 0.13 * v * v + 0.035 * (1 - Math.abs(v))
  if (outline === 'heart') return 0.1 * v ** 4 + 0.24 * (1 - Math.abs(v)) ** 1.5
  return 0
}

/** Adds the sheet through `vertex` and `triangle`. A pointed one ends in a single vertex. */
export function leafSheet(s: SheetSpec, vertex: SheetVertex, triangle: SheetTriangle): void {
  const cos = Math.cos(s.yaw)
  const sin = Math.sin(s.yaw)
  const pointed = s.outline === 'blade' || s.outline === 'leaf'
  let along = 0
  let up = 0
  let before = -1
  for (let k = 0; k <= s.rows; k++) {
    const u = k / s.rows
    const pitch = s.rise + s.curl * u
    if (k > 0) {
      const mid = s.rise + s.curl * ((k - 0.5) / s.rows)
      along += (Math.cos(mid) * s.length) / s.rows
      up += (Math.sin(mid) * s.length) / s.rows
    }
    const ca = Math.cos(pitch)
    const sa = Math.sin(pitch)
    const half = outlineAt(s.outline, u) * s.width * 0.5
    let first = -1
    const cols = pointed && k === s.rows ? 0 : s.cols
    for (let c = 0; c <= cols; c++) {
      const v = cols === 0 ? 0 : (c / cols) * 2 - 1
      const side = v * half
      // (the more of a petal is behind a point, the more of the cut it takes)
      const back = endCut(s.outline, v) * s.length * u * u * u
      const lift = s.cup * half * v * v
      const a = along - ca * back - sa * lift
      const y = up - sa * back + ca * lift
      // the upper side's normal, leaning in where the edges rise
      const lean = -2 * s.cup * v
      const l = Math.hypot(1, lean)
      const n = -sa / l
      const w = lean / l
      const i = vertex(u, v, s.x + cos * a - sin * side, s.y + y, s.z + sin * a + cos * side, cos * n - sin * w, ca / l, sin * n + cos * w)
      if (c === 0) first = i
    }
    if (before >= 0) {
      if (cols === 0) for (let c = 0; c < s.cols; c++) triangle(before + c, before + c + 1, first)
      else
        for (let c = 0; c < cols; c++) {
          triangle(before + c, before + c + 1, first + c + 1)
          triangle(before + c, first + c + 1, first + c)
        }
    }
    before = first
  }
}

/** A round stalk through `points` ([x, y, z, radius] each), of `sides` sides; `vertex` gets how far along (`u`) and around (`v`, 0…1). */
export function stalk(points: ReadonlyArray<readonly [number, number, number, number]>, sides: number, vertex: SheetVertex, triangle: SheetTriangle): void {
  let before = -1
  for (let k = 0; k < points.length; k++) {
    const [x, y, z, r] = points[k]!
    let first = -1
    for (let c = 0; c < sides; c++) {
      const a = (c / sides) * Math.PI * 2
      const i = vertex(k / (points.length - 1), c / sides, x + Math.cos(a) * r, y, z + Math.sin(a) * r, Math.cos(a), 0, Math.sin(a))
      if (c === 0) first = i
    }
    if (before >= 0)
      for (let c = 0; c < sides; c++) {
        const n = (c + 1) % sides
        triangle(before + c, first + n, before + n)
        triangle(before + c, first + c, first + n)
      }
    before = first
  }
}
