/**
 * The outline of the land: one curve for drawing it, walking against it and clicking on it (pure).
 *
 * A layer of the world is a grid of cells, solid or not. Around every corner where four cells meet
 * lies a square (half a block each way); the outline crosses its sides only in their middles — where
 * two neighbouring cells differ — and between them runs straight or along an arc. So the outline is
 * local (four cells decide a square), never further than `OFFSET_MAX` from the cells' own edges, and
 * a staircase of cells reads as one soft diagonal.
 */

/** The four cells round a corner, as bits: 1 (−x −z), 2 (+x −z), 4 (−x +z), 8 (+x +z). */
export type CornerMask = number

/** Middle of an arc on its square's diagonal, from the corner (0.25 = a straight cut, 0.146 = a quarter circle). */
const SAG = 0.2
const CHORD = Math.SQRT1_2
const RISE = (0.25 - SAG) * Math.SQRT2
/** An arc's radius, and where its centre lies on the diagonal. */
const R = ((CHORD * CHORD) / 4 + RISE * RISE) / (2 * RISE)
const C = SAG + R * Math.SQRT1_2
/** The outline is never further than this (blocks) from the cells' edges. */
export const OFFSET_MAX = SAG * Math.SQRT2
/** What a point far from any outline measures (blocks). */
export const FAR = 0.5

export type SolidCell = (x: number, z: number) => boolean

export function cornerMask(solid: SolidCell, i: number, j: number): CornerMask {
  return (solid(i - 1, j - 1) ? 1 : 0) | (solid(i, j - 1) ? 2 : 0) | (solid(i - 1, j) ? 4 : 0) | (solid(i, j) ? 8 : 0)
}

/** How deep inside the land (negative: outside) a point is, and the way out (a unit vector). */
export interface Edge {
  d: number
  nx: number
  nz: number
}

const toCorner = (out: Edge, u: number, v: number, su: number, sv: number, inside: boolean): void => {
  const x = u - su * C
  const z = v - sv * C
  const l = Math.hypot(x, z) || 1
  const k = inside ? 1 : -1
  out.d = (R - l) * k
  out.nx = (x / l) * k
  out.nz = (z / l) * k
}
const second: Edge = { d: 0, nx: 0, nz: 0 }

/** Measure the point (u, v) of a corner's square (−½…½ from the corner). */
export function edgeAt(mask: CornerMask, u: number, v: number, out: Edge): Edge {
  switch (mask) {
    case 0:
    case 15:
      out.d = mask ? FAR : -FAR
      out.nx = out.nz = 0
      return out
    case 5: // the −x half
    case 10:
      out.d = mask === 5 ? -u : u
      out.nx = mask === 5 ? 1 : -1
      out.nz = 0
      return out
    case 3: // the −z half
    case 12:
      out.d = mask === 3 ? -v : v
      out.nx = 0
      out.nz = mask === 3 ? 1 : -1
      return out
    case 9:
    case 6: {
      // two corners that only touch: each its own
      const s = mask === 9 ? 1 : -1
      toCorner(out, u, v, -1, -s, true)
      toCorner(second, u, v, 1, s, true)
      if (second.d > out.d) ((out.d = second.d), (out.nx = second.nx), (out.nz = second.nz))
      return out
    }
    case 1:
    case 14:
      toCorner(out, u, v, -1, -1, mask === 1)
      return out
    case 2:
    case 13:
      toCorner(out, u, v, 1, -1, mask === 2)
      return out
    case 4:
    case 11:
      toCorner(out, u, v, -1, 1, mask === 4)
      return out
    default:
      toCorner(out, u, v, 1, 1, mask === 8)
      return out
  }
}

/** Is the point (x, z) on the land drawn for a layer of cells? */
export function onLand(solid: SolidCell, x: number, z: number): boolean {
  const i = Math.floor(x + 0.5)
  const j = Math.floor(z + 0.5)
  return edgeAt(cornerMask(solid, i, j), x - i, z - j, scratch).d > 0
}
const scratch: Edge = { d: 0, nx: 0, nz: 0 }

/**
 * The way (`out.nx`, `out.nz`, blocks) from a point of the arc round a cell's lone corner out to the cell's own straight
 * side, seen from the cell's middle; nothing at any other corner. What stands on the cell needs the whole of it.
 */
export function toSquare(mask: CornerMask, u: number, v: number, out: Edge): Edge {
  out.nx = out.nz = 0
  if (mask !== 1 && mask !== 2 && mask !== 4 && mask !== 8) return out
  const su = mask === 1 || mask === 4 ? -1 : 1
  const sv = mask === 1 || mask === 2 ? -1 : 1
  const near = Math.min(u * su, v * sv)
  if (near <= 0 || near >= 0.5) return out
  const k = 0.5 / (0.5 - near) - 1
  out.nx = (u - su * 0.5) * k
  out.nz = (v - sv * 0.5) * k
  return out
}

/** Pieces an arc is cut into for walking against it. */
const ARC_PIECES = 4

/** The outline inside a corner's square as segments x0, z0, x1, z1 … from the corner; the same array every time. */
export function segmentsOf(mask: CornerMask): Float32Array {
  return SEGMENTS[mask]!
}

const SEGMENTS: Float32Array[] = Array.from({ length: 16 }, (_, mask) => {
  const out: number[] = []
  const arc = (su: number, sv: number) => {
    const a0 = Math.atan2(0 - C, 0.5 - C)
    const a1 = Math.atan2(0.5 - C, 0 - C)
    // the short way round
    const span = Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0))
    for (let k = 0; k < ARC_PIECES; k++)
      for (const t of [k / ARC_PIECES, (k + 1) / ARC_PIECES]) out.push(su * (C + R * Math.cos(a0 + span * t)), sv * (C + R * Math.sin(a0 + span * t)))
  }
  if (mask === 5 || mask === 10) out.push(0, -0.5, 0, 0.5)
  else if (mask === 3 || mask === 12) out.push(-0.5, 0, 0.5, 0)
  else {
    if (mask === 1 || mask === 14 || mask === 9) arc(-1, -1)
    if (mask === 2 || mask === 13 || mask === 6) arc(1, -1)
    if (mask === 4 || mask === 11 || mask === 6) arc(-1, 1)
    if (mask === 8 || mask === 7 || mask === 9) arc(1, 1)
  }
  return Float32Array.from(out)
})
