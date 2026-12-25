/** Chance by the place alone: the same cell and seed always draw the same number. Pure. */

export const SIDES: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
]

/** A hash of integers to 0…1 (one stream per `k`). */
export function cellHash(x: number, z: number, k: number, seed: number): number {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(z | 0, 0x165667b1) ^ Math.imul(k | 0, 0x9e3779b1) ^ Math.imul(seed | 0, 0x85ebca77)
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d)
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39)
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296
}

/** Smooth value noise in 0…1 over the hash. */
export function noise(x: number, z: number, seed: number): number {
  const x0 = Math.floor(x)
  const z0 = Math.floor(z)
  let fx = x - x0
  let fz = z - z0
  fx = fx * fx * (3 - 2 * fx)
  fz = fz * fz * (3 - 2 * fz)
  const a = cellHash(x0, z0, 7, seed)
  const b = cellHash(x0 + 1, z0, 7, seed)
  const c = cellHash(x0, z0 + 1, 7, seed)
  const d = cellHash(x0 + 1, z0 + 1, 7, seed)
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz
}
