/** What the sky has in store (pure, tested in tests/plugins/sky/sky.test.ts): the same island and date, the same sky. */

/** A yearly shower of shooting stars: nights `from` … `to` ([month 1–12, day], may pass the new year). */
export interface Shower {
  id: string
  from: [number, number]
  to: [number, number]
  /** Shooting stars a minute. */
  rate: number
}

/** 0…1 for an island's seed, a day and a purpose. */
export function roll(seed: number, day: number, salt: number): number {
  let h = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(day, 0xc2b2ae35) ^ Math.imul(salt, 0x27d4eb2f)
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d)
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39)
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296
}

/** The day a night began on: after midnight it is still last evening's night. */
export const nightOf = (dayIndex: number, hour: number): number => (hour < 12 ? dayIndex - 1 : dayIndex)

/** The shower of a date (month 1–12), if any. */
export function showerOn<T extends Shower>(list: readonly T[], month: number, day: number): T | undefined {
  const at = month * 100 + day
  return list.find(({ from, to }) => {
    const a = from[0] * 100 + from[1]
    const b = to[0] * 100 + to[1]
    return a <= b ? at >= a && at <= b : at >= a || at <= b
  })
}

/** 0…1: how dark it is — dusk from `dusk`, dawn until `dawn`, an hour soft at both ends. */
export function darkness(hour: number, dusk: number, dawn: number): number {
  const t = hour >= 12 ? hour - dusk : dawn - hour
  return Math.min(1, Math.max(0, t))
}

/** 1 at `at`, down to 0 `width` hours either side. */
export function goldenAt(hour: number, at: number, width: number): number {
  const d = Math.abs(hour - at) / width
  return d >= 1 ? 0 : (1 - d * d) * (1 - d * d)
}

/** Which of `n` dawns or dusks (`salt`) a day has. */
export const pickGlow = (seed: number, day: number, salt: number, n: number): number => Math.floor(roll(seed, day, salt) * n)
