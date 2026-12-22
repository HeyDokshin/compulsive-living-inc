/**
 * Steady random numbers: the same row for the same seed, so an island is the same every time it is made and a
 * day's picks stay put all day. Pure (tested in tests/engine/util/random.test.ts). For a single steady number or
 * a day's pick out of a list see `daily.ts` (`hash01`, `pickDaily`).
 */

/**
 * A row of numbers in [0, 1) for a seed. What the game's plugins scatter and choose by (flowers, weeds, shells,
 * who moves in first): the row for a seed never changes, or old islands would.
 */
export function seededRandom(seed: number): () => number {
  let s = seed >>> 0
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296
}

/** A seed for one day of an island: `seededRandom(daySeed(api.world.seed, api.time.dayIndex))`. */
export function daySeed(seed: number, day: number): number {
  return (seed ^ Math.imul(day, 0x9e3779b1)) >>> 0
}

/** A better-mixed row for a seed: what the island's shape and the textures are made with. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
