/** Which tree stands where (pure): the same cell always gives the same one. */

/** A steady number 0…1 for a cell (`salt`: another one for another question). */
export function cellRandom(x: number, z: number, salt = 0): number {
  let h = (Math.imul(x | 0, 0x1f123bb5) ^ Math.imul(z | 0, 0x5f356495) ^ Math.imul(salt + 1, 0x2545f491)) >>> 0
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296
}

/** How many fruit a wild tree of the island `seed` starts with: 0…max, the same for the same cell. */
export function firstFruit(seed: number, x: number, z: number, max: number): number {
  return Math.floor(cellRandom(x, z, seed ^ 0x3f7) * (max + 1))
}

/** A row of steady numbers 0…1 for a day of the island `seed`. */
export function dayRandom(seed: number, day: number): () => number {
  let s = (seed ^ Math.imul(day, 0x9e3779b1)) >>> 0
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296
}

/** Does a stick come down from the tree in this cell on this day? (`chance` 0…1; asking again changes nothing.) */
export function stickFalls(seed: number, day: number, x: number, z: number, chance: number): boolean {
  return cellRandom(x, z, seed ^ Math.imul(day, 0x9e3779b1)) < chance
}

/** One of a tree's looks, by where it stands. */
export function lookAt(looks: readonly string[], x: number, z: number): string | undefined {
  return looks[Math.floor(cellRandom(x, z) * looks.length)]
}

/** One of the kinds by their weights, `r` 0…1 (none weighs anything: undefined). */
export function pickWeighted<T extends { weight: number }>(kinds: readonly T[], r: number): T | undefined {
  let sum = 0
  for (const k of kinds) sum += k.weight
  let left = r * sum
  let last: T | undefined
  for (const k of kinds) {
    if (k.weight <= 0) continue
    last = k
    if ((left -= k.weight) < 0) return k
  }
  return last
}
