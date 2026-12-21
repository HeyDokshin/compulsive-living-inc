/**
 * A villager's day (pure, tested in tests/plugins/villagers/villagers.test.ts): the mood they wake up in, what they put
 * on, the question they have and what they would ask for. All of it follows from the island, the date
 * and their character, so the same day is the same after a reload or a trip back in time. None of it
 * opens or closes anything: it only colors what they say and how they look.
 */
import { hash01, pickDaily } from '@sdk'

export interface DayLook {
  day: number
  mood: string
  /** The outfit of the day (none: their own). */
  outfit?: string
}

/** One of `weights`' keys, the same all day for the same `salt`; null when there is nothing to pick from. */
export function weighted(weights: Readonly<Record<string, number>>, seed: number, day: number, salt: string): string | null {
  const keys = Object.keys(weights)
    .filter((k) => weights[k]! > 0)
    .sort()
  const total = keys.reduce((n, k) => n + weights[k]!, 0)
  if (!total) return null
  let r = hash01(seed, day, salt, 0) * total
  for (const k of keys) if ((r -= weights[k]!) < 0) return k
  return keys[keys.length - 1]!
}

/** What the day brings: a mood by character, and now and then (`changeChance`) other clothes from their wardrobe. */
export function dayLook(
  v: { id: string; outfit?: string },
  opts: { moods: Readonly<Record<string, number>>; wardrobe: readonly string[]; changeChance: number; seed: number; day: number },
): DayLook {
  const { seed, day } = opts
  const look: DayLook = { day, mood: weighted(opts.moods, seed, day, `${v.id}:mood`) ?? 'villagers:calm' }
  const others = opts.wardrobe.filter((o) => o !== v.outfit)
  if (others.length && hash01(seed, day, `${v.id}:change`, 0) < opts.changeChance) look.outfit = pickDaily(others, 1, seed, day, `${v.id}:outfit`)[0]!
  return look
}
