/**
 * What of a tree is crown, worked out once from its shape and its picture: which points are leaves (and not bark),
 * which way the crown faces round about them, and how far they stick out of it. The picture alone can't tell: it has
 * tan rings and dark cracks painted on the leaves, and asking the hue of each pixel drew every one of them as an
 * outline as soon as the season changed the colour around. A point is what most of the points around it are.
 * Pure: no three.js, tested in tests/engine/models/crown.test.ts.
 */

/** Of each point, 0…255: leaf (0 bark), the crown round it faces up (128 sideways), it stands out of it (128 even; bark: 0), open to the sky. */
export const CROWN_CHANNELS = 4

export interface CrownShape {
  position: ArrayLike<number>
  normal: ArrayLike<number>
  /** How green or pink the picture is at a point (0…1), seen from afar. */
  leafy: ArrayLike<number>
}

/** The cells the points are gathered in (voxels), and how many times they are spread to their neighbours. */
const CELL = 0.9
const NEAR = 2
const WIDE = 3
/** A point is a leaf where this share of what is around it is. */
const LEAF_FROM = 0.4
const LEAF_FULL = 0.62
/**
 * A point's own slope counts too, less this much (−1…1): the tiers of a fir look up though the cone they make up
 * looks aside, and snow lies on them.
 */
const TIER = 0.2
/** Sticking out by this much (voxels) is all the way out. */
const OUT = 0.9

/** How much of a leaf's hue a colour has (linear, 0…1): green or pink, not brown. */
export function leafHue(r: number, g: number, b: number): number {
  const most = Math.max(r, g, b, 1e-4)
  // (olive is a leaf too, as green as it is red, but not grey: it has little blue in it)
  const olive = step((g - r) / most, -0.08, 0.02) * step((most - b) / most, 0.35, 0.6)
  return Math.max(olive, step((g - r) / most, 0.04, 0.14), step((Math.min(r, b) - g) / most, 0.02, 0.1))
}

const step = (v: number, a: number, b: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** Sums over the cells round every point: the leaves, the points, their normals and places. */
const SUMS = 8

/** A tree's crown in cells, asked for any points of it: its own, and those of its light copy. */
export type CrownField = (position: ArrayLike<number>, normal: ArrayLike<number>) => Uint8Array

export function crownField({ position, normal, leafy }: CrownShape): CrownField {
  const n = leafy.length
  const lo = [Infinity, Infinity, Infinity]
  const hi = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < n * 3; i++) {
    const k = i % 3
    const v = position[i]!
    if (v < lo[k]!) lo[k] = v
    if (v > hi[k]!) hi[k] = v
  }
  if (!n) (lo.fill(0), hi.fill(0))
  // (empty cells all round, so that nothing is asked for outside; a light copy may stick out of the tree a little)
  const pad = NEAR + WIDE + 2
  const dim = lo.map((v, k) => Math.ceil((hi[k]! - v) / CELL) + 2 * pad + 1) as [number, number, number]
  const [w, h, d] = dim
  const cell = (v: number, k: number) => Math.min(dim[k]! - 2, Math.max(0, (v - lo[k]!) / CELL + pad))
  const near = new Float32Array(w * h * d * SUMS)
  for (let i = 0; i < n; i++) {
    const c = ((Math.round(cell(position[i * 3 + 2]!, 2)) * h + Math.round(cell(position[i * 3 + 1]!, 1))) * w + Math.round(cell(position[i * 3]!, 0))) * SUMS
    near[c]! += leafy[i]!
    near[c + 1]! += 1
    for (let k = 0; k < 3; k++) {
      near[c + 2 + k]! += normal[i * 3 + k]!
      near[c + 5 + k]! += position[i * 3 + k]!
    }
  }
  let sums = near
  for (let r = 0; r < NEAR; r++) sums = spread(sums, dim)
  const about = sums
  for (let r = 0; r < WIDE; r++) sums = spread(sums, dim)
  // how much of the crown lies over each cell, from the top down
  const over = new Float32Array(w * h * d)
  for (let z = 0; z < d; z++)
    for (let x = 0; x < w; x++) {
      let above = 0
      for (let y = h - 1; y >= 0; y--) {
        const c = (z * h + y) * w + x
        over[c] = above
        above = above * 0.94 + (sums[c * SUMS + 1]! > 0.5 ? 0.1 : 0)
      }
    }
  return (at, facing) => {
    const count = at.length / 3
    const out = new Uint8Array(count * CROWN_CHANNELS)
    const got = new Float32Array(SUMS)
    for (let i = 0; i < count; i++) {
      const o = i * CROWN_CHANNELS
      const x = cell(at[i * 3]!, 0)
      const y = cell(at[i * 3 + 1]!, 1)
      const z = cell(at[i * 3 + 2]!, 2)
      read(about, dim, x, y, z, got)
      out[o] = byte(step(got[0]! / Math.max(1e-6, got[1]!), LEAF_FROM, LEAF_FULL))
      read(sums, dim, x, y, z, got)
      const many = Math.max(1e-6, got[1]!)
      const up = Math.max(got[3]! / Math.max(1e-6, Math.hypot(got[2]!, got[3]!, got[4]!)), facing[i * 3 + 1]! - TIER)
      let stands = 0
      for (let k = 0; k < 3; k++) stands += (at[i * 3 + k]! - got[5 + k]! / many) * facing[i * 3 + k]!
      out[o + 1] = byte(up * 0.5 + 0.5)
      out[o + 2] = out[o] ? byte((stands / OUT) * 0.5 + 0.5) : 0
      out[o + 3] = byte(1 - over[(Math.round(z) * h + Math.round(y)) * w + Math.round(x)]!)
    }
    return out
  }
}

const byte = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255)

/** Every cell the mean of itself (twice) and its neighbours, along each axis in turn. */
function spread(from: Float32Array, dim: readonly [number, number, number]): Float32Array<ArrayBuffer> {
  const steps = [SUMS, dim[0] * SUMS, dim[0] * dim[1] * SUMS]
  let a = new Float32Array(from)
  for (const s of steps) {
    const b = new Float32Array(a.length)
    for (let i = s; i < a.length - s; i++) b[i] = a[i]! * 0.5 + (a[i - s]! + a[i + s]!) * 0.25
    a = b
  }
  return a
}

/** The sums at a place between the cells. */
function read(sums: Float32Array, dim: readonly [number, number, number], x: number, y: number, z: number, out: Float32Array): void {
  out.fill(0)
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const iz = Math.floor(z)
  for (let k = 0; k < 8; k++) {
    const dx = k & 1
    const dy = (k >> 1) & 1
    const dz = k >> 2
    const share = Math.abs(1 - dx - (x - ix)) * Math.abs(1 - dy - (y - iy)) * Math.abs(1 - dz - (z - iz))
    const c = (((iz + dz) * dim[1] + iy + dy) * dim[0] + ix + dx) * SUMS
    for (let j = 0; j < SUMS; j++) out[j]! += sums[c + j]! * share
  }
}
