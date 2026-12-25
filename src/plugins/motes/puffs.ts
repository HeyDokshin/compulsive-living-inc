/** How the seeds on their fluff come: in puffs, a bunch at a time, with little in the air between them (pure, tested in tests/plugins/motes/puffs.test.ts). */

export interface PuffRules {
  /** A puff about every so many seconds, lasting so many (less than that). */
  every: number
  lasts: number
  /** The share of the seeds in the air between puffs (0…1). */
  calm: number
}

/** The golden ratio's fraction: `n` steps of it spread evenly over 0…1. */
const GOLDEN = 0.618034

const part = (v: number) => v - Math.floor(v)

/** The share of the seeds in the air at `t` seconds (0…1): each puff at its own moment and of its own strength. */
export function puff(t: number, r: PuffRules): number {
  const n = Math.floor(t / r.every)
  const own = part((n + 1) * GOLDEN)
  const u = (t - n * r.every - own * Math.max(0, r.every - r.lasts)) / r.lasts
  if (u <= 0 || u >= 1) return r.calm
  const rise = Math.min(1, Math.sin(u * Math.PI) * 1.5)
  return r.calm + (1 - r.calm) * (0.6 + 0.4 * own) * rise * rise * (3 - 2 * rise)
}

/** Where seed `i` starts in its box (x, y, z: 0…1), into `out[to…]`: `spread` (0…1) at most from the middle of its bunch. They fill in turn, so each puff has some of every bunch. */
export function inBunch(i: number, bunches: number, spread: number, out: Float32Array, to: number): void {
  const b = i % bunches
  const turn = part(i * GOLDEN) * Math.PI * 2
  const off = Math.sqrt(part(i * 0.7548777 + 0.2)) * spread
  out[to] = part(part((b + 1) * GOLDEN) + Math.cos(turn) * off)
  out[to + 1] = part(i * 0.5698403 + 0.1)
  out[to + 2] = part(part((b + 1) * 0.7548777) + Math.sin(turn) * off)
}
