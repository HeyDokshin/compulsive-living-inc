/**
 * Stairs of a room, as plain geometry (pure, tested): a `flight` against a wall, up to the top of the walls
 * with a landing in the corner, and a `well`, the opening in the floor another flight comes up through.
 * Both are laid out along a line: `s` runs over the cells from the one stepped on first, `w` across them
 * from the wall (0) to the open side (1), heights are from the floor.
 */
import type { MeshBuilder } from './geometry'

export interface Cell {
  x: number
  z: number
}

export interface StairLine {
  /** Cells in a row, the one stepped on first in front. */
  cells: ReadonlyArray<Cell>
  /** The way they go on (unit, along x or z). */
  dir: Cell
  /** Towards the wall they run along (unit, across `dir`). */
  wall: Cell
}

export interface StairBuilders {
  /** What is under the steps. */
  body: MeshBuilder
  tread: MeshBuilder
  support?: (x0: number, x1: number, z0: number, z1: number, y: number) => void
  /** Stringers, posts and panel frames. */
  trim: MeshBuilder
  rail: MeshBuilder
}

export interface StairSizes {
  /** Steps per cell. */
  steps: number
  /** Thickness of a step, how far it stands out. */
  tread: number
  nosing: number
  /** Height of a handrail above the steps; width of its posts. */
  rail: number
  post: number
  /** How deep the board along the side is. */
  stringer: number
}

type P3 = [number, number, number]
type Shade = (y: number) => number

/** Rise of one step and its depth, for a flight of `cells` cells up to `height`. */
export function stepOf(cells: number, height: number, steps: number): { n: number; run: number; rise: number } {
  const n = cells * steps
  return { n, run: cells / n, rise: height / n }
}

/** Boxes and sloped boards in the (s, y, w) of a line of stairs. */
function frame(line: StairLine, floor: number, stairs: StairBuilders) {
  const first = line.cells[0]!
  const { dir, wall } = line
  // where s = 0 and w = 0 meet: the corner of the first cell at its outer edge, by the wall
  const ox = first.x + 0.5 - dir.x * 0.5 + wall.x * 0.5
  const oz = first.z + 0.5 - dir.z * 0.5 + wall.z * 0.5
  const at = (s: number, y: number, w: number): P3 => [ox + dir.x * s - wall.x * w, floor + y, oz + dir.z * s - wall.z * w]
  const box = (b: MeshBuilder, s0: number, s1: number, y0: number, y1: number, w0: number, w1: number, shade?: Shade) => {
    const p = at(s0, y0, w0)
    const q = at(s1, y1, w1)
    const lo: P3 = [Math.min(p[0], q[0]), p[1], Math.min(p[2], q[2])]
    const hi: P3 = [Math.max(p[0], q[0]), q[1], Math.max(p[2], q[2])]
    b.box(lo, hi, [], shade && ((y) => shade(y - floor)))
    if (b === stairs.tread) stairs.support?.(lo[0], hi[0], lo[2], hi[2], hi[1])
  }
  /** A flat face given round its edge either way; `n` in (s, y, w) says which side is seen. */
  const face = (b: MeshBuilder, pts: ReadonlyArray<readonly [number, number, number]>, n: P3, shade?: Shade) => {
    const p = pts.map(([s, y, w]) => at(s, y, w))
    const world: P3 = [dir.x * n[0] - wall.x * n[2], n[1], dir.z * n[0] - wall.z * n[2]]
    const u = [p[1]![0] - p[0]![0], p[1]![1] - p[0]![1], p[1]![2] - p[0]![2]] as const
    const v = [p[2]![0] - p[0]![0], p[2]![1] - p[0]![1], p[2]![2] - p[0]![2]] as const
    const turn = (u[1] * v[2] - u[2] * v[1]) * world[0] + (u[2] * v[0] - u[0] * v[2]) * world[1] + (u[0] * v[1] - u[1] * v[0]) * world[2]
    const order = turn >= 0 ? [0, 1, 2, 3] : [3, 2, 1, 0]
    b.quad(
      order.map((i) => p[i]!),
      world,
      shade ? order.map((i) => shade(pts[i]![1])) : undefined,
    )
  }
  /** A board between two lines over s: heights (low, high) at each end, from w0 to w1 across. */
  const board = (b: MeshBuilder, s0: number, s1: number, a: readonly [number, number], z: readonly [number, number], w0: number, w1: number) => {
    const slope = (z[1] - a[1]) / (s1 - s0)
    const len = Math.hypot(1, slope)
    face(b, [[s0, a[0], w1], [s1, z[0], w1], [s1, z[1], w1], [s0, a[1], w1]], [0, 0, 1]) // prettier-ignore
    face(b, [[s0, a[0], w0], [s1, z[0], w0], [s1, z[1], w0], [s0, a[1], w0]], [0, 0, -1]) // prettier-ignore
    face(b, [[s0, a[1], w0], [s1, z[1], w0], [s1, z[1], w1], [s0, a[1], w1]], [-slope / len, 1 / len, 0]) // prettier-ignore
    face(b, [[s0, a[0], w0], [s1, z[0], w0], [s1, z[0], w1], [s0, a[0], w1]], [slope / len, -1 / len, 0]) // prettier-ignore
    face(b, [[s0, a[0], w0], [s0, a[1], w0], [s0, a[1], w1], [s0, a[0], w1]], [-1, 0, 0]) // prettier-ignore
    face(b, [[s1, z[0], w0], [s1, z[1], w0], [s1, z[1], w1], [s1, z[0], w1]], [1, 0, 0]) // prettier-ignore
  }
  return { box, face, board }
}

/**
 * A flight up to `height`, its cells followed by one more for the landing. `closed`: the side under the steps
 * is panelled down to the floor; otherwise the steps lie on two stringers with air below.
 */
export function buildFlight(b: StairBuilders, line: StairLine, floor: number, height: number, closed: boolean, z: StairSizes): void {
  const f = frame(line, floor, b)
  const L = line.cells.length
  const { n, run, rise } = stepOf(L, height, z.steps)
  const slope = rise / run
  const side = 0.92
  for (let i = 0; i < n; i++) {
    f.box(b.tread, i * run - z.nosing, (i + 1) * run + (closed ? 0 : z.nosing), (i + 1) * rise - z.tread, (i + 1) * rise, 0, 0.99)
    if (closed) f.box(b.body, i * run, (i + 1) * run, 0, (i + 1) * rise - z.tread, 0, side)
  }
  // the landing
  f.box(b.tread, L - z.nosing, L + 1, height - z.tread, height, 0, 0.99)
  if (closed) f.box(b.body, L, L + 1, 0, height - z.tread, 0, side)
  // the board along the side(s), cut level at the floor
  const deep = z.stringer
  const cut = deep / slope
  for (const [w0, w1] of closed
    ? [[side - 0.01, 0.965]]
    : [
        [0.05, 0.12],
        [0.88, 0.95],
      ]) {
    // prettier-ignore
    f.board(b.trim, 0, cut, [0, 0.001], [0, deep], w0!, w1!)
    f.board(b.trim, cut, L, [0, deep], [height - deep, height], w0!, w1!)
    f.box(b.trim, L, L + 1, height - z.tread - deep * 0.7, height - z.tread, w0!, w1!)
  }
  if (closed) {
    // a baseboard, and a post under the stringer at every cell: panels
    f.box(b.trim, cut, L + 1, 0, 0.16, side - 0.01, 0.955)
    for (let s = 1; s <= L; s++) f.box(b.trim, s - 0.04, s + 0.04, 0.16, Math.min(s * slope, height) - deep * 0.5, side - 0.01, 0.95)
    f.box(b.trim, L + 0.92, L + 1, 0.16, height - deep * 0.5, side - 0.01, 0.95)
  } else {
    // legs under the landing
    f.box(b.trim, L + 0.02, L + 0.14, 0, height - z.tread, 0.85, 0.97)
    f.box(b.trim, L + 0.86, L + 0.98, 0, height - z.tread, 0.85, 0.97)
  }
  // the rail: a post at the foot and one at the landing, a thin baluster on every step
  const w = 0.92
  const half = z.post / 2
  const top = (s: number) => s * slope + rise + z.rail
  f.box(b.rail, half, half + z.post, 0, top(half) + 0.1, w - half, w + half)
  f.box(b.rail, L - half, L + half, height - z.tread, height + z.rail + 0.1, w - half, w + half)
  f.board(b.rail, z.post, L, [top(z.post) - 0.07, top(z.post)], [height + z.rail - 0.07, height + z.rail], w - 0.04, w + 0.04)
  f.box(b.rail, L, L + 1, height + z.rail - 0.07, height + z.rail, w - 0.04, w + 0.04)
  for (let i = 1; i < n; i++)
    f.box(
      b.rail,
      (i + 0.5) * run - 0.018,
      (i + 0.5) * run + 0.018,
      (i + 1) * rise,
      Math.min(top((i + 0.5) * run), height + z.rail) - 0.06,
      w - 0.018,
      w + 0.018,
    )
  for (let s = run; s < 1; s += run) f.box(b.rail, L + s - 0.018, L + s + 0.018, height, height + z.rail - 0.06, w - 0.018, w + 0.018)
}

/** What is left of a flight when its wall is cut low for the camera. */
export function buildCutFlight(b: StairBuilders, line: StairLine, floor: number, height: number, low: number, z: StairSizes): void {
  const f = frame(line, floor, b)
  const L = line.cells.length
  const { n, run, rise } = stepOf(L, height, z.steps)
  let i = 0
  for (; i < n && (i + 1) * rise <= low; i++) {
    f.box(b.tread, i * run - z.nosing, (i + 1) * run, (i + 1) * rise - z.tread, (i + 1) * rise, 0, 0.99)
    f.box(b.body, i * run, (i + 1) * run, 0, (i + 1) * rise - z.tread, 0, 0.92)
  }
  f.box(b.body, i * run, L + 1, 0, low, 0, 0.92)
  f.box(b.trim, i * run, L + 1, low, low + 0.04, 0, 0.94)
}

/** A well: steps going down from the first cell at `slope` (blocks per cell), into the dark `depth` below. */
export function buildWell(
  b: StairBuilders & { shaft: MeshBuilder },
  line: StairLine,
  floor: number,
  slope: number,
  depth: number,
  dark: number,
  z: StairSizes,
): void {
  const f = frame(line, floor, b)
  const L = line.cells.length
  const run = 1 / z.steps
  const rise = slope / z.steps
  const shade: Shade = (y) => 1 - (1 - dark) * Math.min(1, Math.max(0, -y / depth))
  for (let i = 0; i * run < L - 1e-6 && (i + 1) * rise < depth; i++) {
    const y = -(i + 1) * rise
    f.box(b.tread, i * run, (i + 1) * run + z.nosing, y - z.tread, y, 0, 1, shade)
    f.box(b.body, i * run, (i + 1) * run, -depth, y - z.tread, 0, 1, shade)
  }
  // the sides, seen from inside only, and the dark at the bottom
  f.face(b.shaft, [[0, -depth, 0], [L, -depth, 0], [L, 0, 0], [0, 0, 0]], [0, 0, 1], shade) // prettier-ignore
  f.face(b.shaft, [[0, -depth, 1], [L, -depth, 1], [L, 0, 1], [0, 0, 1]], [0, 0, -1], shade) // prettier-ignore
  f.face(b.shaft, [[L, -depth, 0], [L, -depth, 1], [L, 0, 1], [L, 0, 0]], [-1, 0, 0], shade) // prettier-ignore
  f.face(b.shaft, [[0, -depth, 0], [L, -depth, 0], [L, -depth, 1], [0, -depth, 1]], [0, 1, 0], shade) // prettier-ignore
  f.face(b.shaft, [[0, -rise, 0], [0, -rise, 1], [0, 0, 1], [0, 0, 0]], [1, 0, 0], shade) // prettier-ignore
  // a frame round the opening and the rail on it, open where one steps in
  f.box(b.trim, 0, L + 0.07, 0, 0.05, 1, 1.07)
  f.box(b.trim, L, L + 0.07, 0, 0.05, 0, 1)
  f.box(b.trim, -0.07, 0, 0, 0.02, 0, 1.07)
  const half = z.post / 2
  const w = 1.035
  const end = L + 0.035
  for (const [s, across] of [[half, w], [end, w]] as const) f.box(b.rail, s - half, s + half, 0.02, z.rail + 0.1, across - half, across + half) // prettier-ignore
  f.box(b.rail, half, end, z.rail - 0.07, z.rail, w - 0.04, w + 0.04)
  f.box(b.rail, end - 0.04, end + 0.04, z.rail - 0.07, z.rail, 0, w)
  for (let s = run; s < L; s += run) f.box(b.rail, s - 0.018, s + 0.018, 0.05, z.rail - 0.06, w - 0.018, w + 0.018)
  for (let a = run; a < 1; a += run) f.box(b.rail, end - 0.018, end + 0.018, 0.05, z.rail - 0.06, a - 0.018, a + 0.018)
}
