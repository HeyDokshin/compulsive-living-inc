/**
 * Tourists, pure (tested in tests/plugins/villagers/tourism.test.ts): who comes to look at the island,
 * how often the rating brings one, and whether one may be asked to stay.
 */

export interface TouristState {
  /** Who comes next, in order (villager ids). */
  queue: string[]
  /** The one on the island now, and the morning they leave. */
  here: { id: string; until: number } | null
  /** The day the next one may come (-1: as soon as the rating lets them). */
  next: number
}

export const noTourists = (): TouristState => ({ queue: [], here: null, next: -1 })

/** Days between tourists at this rating: the highest step reached counts (null: nobody comes yet). */
export function touristEvery(stars: number, tiers: ReadonlyArray<{ stars: number; every: number }>): number | null {
  let best: { stars: number; every: number } | null = null
  for (const t of tiers) if (t.stars <= stars && (!best || t.stars > best.stars)) best = t
  return best ? best.every : null
}

/** The queue with those no longer waiting dropped, topped up to `size` from the rest by `random`. */
export function fillQueue(queue: readonly string[], waiting: readonly string[], size: number, random: () => number): string[] {
  const out = queue.filter((id) => waiting.includes(id)).slice(0, size)
  const rest = waiting.filter((id) => !out.includes(id))
  while (out.length < size && rest.length) out.push(rest.splice(Math.floor(random() * rest.length), 1)[0]!)
  return out
}

export interface Morning {
  /** Days between tourists at today's rating (null: nobody comes). */
  every: number | null
  /** A tourist stays this many days. */
  stay: number
  /** Those who could come: not living here. */
  waiting: readonly string[]
  /** How long the queue is. */
  size: number
  random: () => number
}

/** One morning: the tourist whose time is up leaves, the next one comes if it is their day. */
export function tourMorning(s: TouristState, day: number, o: Morning): { state: TouristState; left: string | null; came: string | null } {
  // (dates from when the calendar was set far ahead: no further off than they can be from this day)
  let here = s.here && o.waiting.includes(s.here.id) ? { ...s.here, until: Math.min(s.here.until, day + o.stay) } : null
  let left: string | null = null
  if (here && day >= here.until) {
    left = here.id
    here = null
  }
  const others = () => o.waiting.filter((id) => id !== here?.id)
  let queue = fillQueue(s.queue, others(), o.size, o.random)
  let next = o.every === null ? s.next : Math.min(s.next, day + o.every)
  let came: string | null = null
  if (!here && o.every !== null && queue.length && day >= next) {
    came = queue[0]!
    here = { id: came, until: day + o.stay }
    next = day + o.every
    queue = fillQueue(queue.slice(1), others(), o.size, o.random)
  }
  return { state: { queue, here, next }, left, came }
}

export type Refusal = 'full' | 'rating'

/** May a tourist be asked to stay: is there room, and has the island stars enough? */
export function mayInvite(living: number, limit: number, stars: number, from: number): Refusal | null {
  return living >= limit ? 'full' : stars < from ? 'rating' : null
}
