/**
 * The floor a piece takes (pure, tested in tests/plugins/decor/footprint.test.ts): a rectangle in blocks round its middle, which
 * may lie on the half cell. A piece's `size` is across × along as it faces the front (rotY 0).
 */
export type Size = readonly [w: number, d: number]
export interface Rect {
  x0: number
  z0: number
  x1: number
  z1: number
}
export const ONE: Size = [1, 1]
/** Pieces move and settle by this much. */
export const HALF = 0.5
const EPS = 0.01

/** Across × along in the world, turned by quarters. */
export const turnedSize = (size: Size, rotY: number): Size => (Math.abs(Math.round(rotY / (Math.PI / 2))) % 2 ? [size[1], size[0]] : size)

export function rectAt(x: number, z: number, size: Size, rotY: number): Rect {
  const [w, d] = turnedSize(size, rotY)
  return { x0: x - w / 2, z0: z - d / 2, x1: x + w / 2, z1: z + d / 2 }
}

export const overlap = (a: Rect, b: Rect): boolean => a.x0 < b.x1 - EPS && b.x0 < a.x1 - EPS && a.z0 < b.z1 - EPS && b.z0 < a.z1 - EPS

/** Is the point within `by` of it? */
export const holds = (r: Rect, x: number, z: number, by = 0): boolean => x > r.x0 - by && x < r.x1 + by && z > r.z0 - by && z < r.z1 + by

export const inCell = (r: Rect, x: number, z: number): boolean => overlap(r, { x0: x, z0: z, x1: x + 1, z1: z + 1 })

/** The cells it reaches into. */
export function cellsOf(r: Rect): Array<{ x: number; z: number }> {
  const out: Array<{ x: number; z: number }> = []
  for (let z = Math.floor(r.z0 + EPS); z < r.z1 - EPS; z++) for (let x = Math.floor(r.x0 + EPS); x < r.x1 - EPS; x++) out.push({ x, z })
  return out
}

/**
 * Middles that let a piece take the cell (x, z), best first: it grows out of the cell the way (wx, wz) points
 * (away from whoever puts it down; right and to the front by default). One as small as a cell has only the cell's own middle.
 */
export function middles(x: number, z: number, size: Size, rotY: number, wx = 1, wz = 1): Array<{ x: number; z: number }> {
  const [w, d] = turnedSize(size, rotY)
  const along = (cell: number, long: number, way: number) =>
    long <= 1 ? [cell + 0.5] : [cell + 0.5 + (way < 0 ? -HALF : HALF), cell + 0.5 + (way < 0 ? HALF : -HALF)]
  return along(z, d, wz).flatMap((mz) => along(x, w, wx).map((mx) => ({ x: mx, z: mz })))
}
