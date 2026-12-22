/**
 * Where mist pools on a still night: in hollows (lower than the ground around them), over water and along its
 * shores, and in woods where the trees stand close. A byte a column of the island, 0 … 255. Pure: no three.js.
 */

export interface PoolRules {
  /** How far round (cells) a hollow is measured against. */
  around: number
  /** A hollow this deep (blocks) under the ground around holds all the mist it can. */
  hollow: number
  /** Water's mist reaches this far onto the shore (cells). */
  shore: number
  /** How thick a wood makes it: the share of cells with a tree × this, at most 1. */
  forest: number
  /** How far round (cells) a wood is measured. */
  trees: number
}

/** In a wood the mist is thinner than over water or in a hollow. */
const WOOD = 0.7

let sums = new Float64Array(0)
let far = new Float32Array(0)

/**
 * Write into `out` how much mist pools on each column: `land` the ground's height, `water` 1 where water lies, `trees`
 * 1 where a tree stands (all x + z · sizeX).
 */
export function mistPools(
  out: Uint8Array,
  sizeX: number,
  sizeZ: number,
  land: ArrayLike<number>,
  water: ArrayLike<number>,
  trees: ArrayLike<number>,
  rules: PoolRules,
): void {
  const n = sizeX * sizeZ
  if (sums.length < (sizeX + 1) * (sizeZ + 1)) sums = new Float64Array((sizeX + 1) * (sizeZ + 1))
  if (far.length < n) far = new Float32Array(n)
  // hollows: lower than the mean of the ground around
  integrate(sums, sizeX, sizeZ, land)
  const a = Math.max(1, Math.round(rules.around))
  for (let z = 0; z < sizeZ; z++)
    for (let x = 0; x < sizeX; x++) {
      const mean = boxMean(sums, sizeX, sizeZ, x, z, a)
      const low = Math.min(1, Math.max(0, (mean - land[x + z * sizeX]!) / rules.hollow))
      out[x + z * sizeX] = Math.round(low * 255)
    }

  // water and its shores: by the distance to the nearest water (a two-pass chamfer)
  distanceTo(far, sizeX, sizeZ, water)
  for (let i = 0; i < n; i++) {
    const wet = Math.max(0, 1 - far[i]! / Math.max(1, rules.shore))
    out[i] = Math.max(out[i]!, Math.round(wet * 255))
  }

  // woods: the share of cells around with a tree
  integrate(sums, sizeX, sizeZ, trees)
  const t = Math.max(1, Math.round(rules.trees))
  for (let z = 0; z < sizeZ; z++)
    for (let x = 0; x < sizeX; x++) {
      const wood = Math.min(1, boxMean(sums, sizeX, sizeZ, x, z, t) * rules.forest) * WOOD
      const i = x + z * sizeX
      out[i] = Math.max(out[i]!, Math.round(wood * 255))
    }
}

/** Summed-area table of `v` into `s` ((sizeX + 1) × (sizeZ + 1)). */
function integrate(s: Float64Array, sizeX: number, sizeZ: number, v: ArrayLike<number>): void {
  const w = sizeX + 1
  for (let x = 0; x <= sizeX; x++) s[x] = 0
  for (let z = 0; z < sizeZ; z++) {
    let row = 0
    s[(z + 1) * w] = 0
    for (let x = 0; x < sizeX; x++) {
      row += v[x + z * sizeX]!
      s[x + 1 + (z + 1) * w] = s[x + 1 + z * w]! + row
    }
  }
}

/** The mean over the square of radius `r` round (x, z), clipped to the island. */
function boxMean(s: Float64Array, sizeX: number, sizeZ: number, x: number, z: number, r: number): number {
  const w = sizeX + 1
  const x0 = Math.max(0, x - r)
  const z0 = Math.max(0, z - r)
  const x1 = Math.min(sizeX, x + r + 1)
  const z1 = Math.min(sizeZ, z + r + 1)
  const sum = s[x1 + z1 * w]! - s[x0 + z1 * w]! - s[x1 + z0 * w]! + s[x0 + z0 * w]!
  return sum / ((x1 - x0) * (z1 - z0))
}

/** Distance (cells, chamfer 1 / √2) from each cell to the nearest one where `v` > 0; large where there is none. */
function distanceTo(d: Float32Array, sizeX: number, sizeZ: number, v: ArrayLike<number>): void {
  const BIG = 1e6
  const D = Math.SQRT2
  for (let i = 0; i < sizeX * sizeZ; i++) d[i] = v[i]! > 0 ? 0 : BIG
  const at = (x: number, z: number) => (x < 0 || z < 0 || x >= sizeX || z >= sizeZ ? BIG : d[x + z * sizeX]!)
  for (let z = 0; z < sizeZ; z++)
    for (let x = 0; x < sizeX; x++) {
      const i = x + z * sizeX
      d[i] = Math.min(d[i]!, at(x - 1, z) + 1, at(x, z - 1) + 1, at(x - 1, z - 1) + D, at(x + 1, z - 1) + D)
    }
  for (let z = sizeZ - 1; z >= 0; z--)
    for (let x = sizeX - 1; x >= 0; x--) {
      const i = x + z * sizeX
      d[i] = Math.min(d[i]!, at(x + 1, z) + 1, at(x, z + 1) + 1, at(x + 1, z + 1) + D, at(x - 1, z + 1) + D)
    }
}

export interface PoolHours {
  /** It starts to gather (hour), and lies full from (hour). */
  gather: number
  full: number
  /** It starts to lift (hour, after sunrise), and is gone by (hour). */
  lift: number
  gone: number
  /** A wind this strong (0…1 of the weather's) blows it all away. */
  calm: number
}

const ramp = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** How much of the pooled mist lies at `hour` (0…24) with this wind (0…1) and rain (0…1): 0 … 1. */
export function poolsNow(hour: number, wind: number, rain: number, h: PoolHours): number {
  // (the night runs past midnight: count the small hours on from the evening)
  const t = hour < h.gather ? hour + 24 : hour
  const night = Math.min(ramp(h.gather, h.full, t), 1 - ramp(h.lift + 24, h.gone + 24, t))
  const still = 1 - ramp(0, h.calm, wind)
  return Math.max(0, night * still * (1 - Math.min(1, rain)))
}
