/**
 * What's been done on the expeditions (pure, tested in tests/plugins/expeditions/expeditions.test.ts): the notes read,
 * the puzzles' things put right, the puzzles solved, the routes finished. Saved with the island.
 */

export interface Progress {
  /** Notes read. */
  notes: string[]
  /** `all` puzzles: which of their things are put right already. */
  done: Record<string, number[]>
  solved: string[]
  /** Routes finished (place ids). */
  goals: string[]
  visits: Record<string, number>
  /** Islets whose trees have been put there (once: from then on they are entities, saved like any other). */
  grown: string[]
  /** Islets' own fruit found (item ids). */
  fruits: string[]
}

export const freshProgress = (): Progress => ({ notes: [], done: {}, solved: [], goals: [], visits: {}, grown: [], fruits: [] })

/**
 * Version 1 had no islet trees and no islet fruit: none grown, none found (saves made after they came,
 * still marked v1, keep theirs).
 */
export const migrateProgress = (d: unknown): Progress => ({ ...freshProgress(), ...(d && typeof d === 'object' ? (d as Partial<Progress>) : {}) })

/** Data from a save, made safe: unknown or broken parts are dropped rather than failing the load. */
export function loadProgress(d: unknown): Progress {
  const p = freshProgress()
  if (!d || typeof d !== 'object') return p
  const o = d as Record<string, unknown>
  const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])
  p.notes = strings(o.notes)
  p.solved = strings(o.solved)
  p.goals = strings(o.goals)
  p.grown = strings(o.grown)
  p.fruits = strings(o.fruits)
  if (o.done && typeof o.done === 'object')
    for (const [k, v] of Object.entries(o.done as Record<string, unknown>))
      if (Array.isArray(v)) p.done[k] = v.filter((x): x is number => Number.isInteger(x) && x >= 0)
  if (o.visits && typeof o.visits === 'object')
    for (const [k, v] of Object.entries(o.visits as Record<string, unknown>)) if (typeof v === 'number' && v >= 0) p.visits[k] = Math.floor(v)
  return p
}

/** Put one thing of an `all` puzzle right; true when that solves it. */
export function putRight(p: Progress, puzzle: string, index: number, count: number): boolean {
  if (p.solved.includes(puzzle)) return false
  const done = (p.done[puzzle] ??= [])
  if (!done.includes(index)) done.push(index)
  if (done.length < count) return false
  p.solved.push(puzzle)
  return true
}

/** An `order` puzzle: the next touch. Returns the new step (0 again after a wrong one) and whether it's solved. */
export function touch(step: number, index: number, count: number): { step: number; wrong: boolean; solved: boolean } {
  if (index !== step) return { step: 0, wrong: true, solved: false }
  return { step: step + 1, wrong: false, solved: step + 1 >= count }
}

/** The route's goal opens once every puzzle of the place is solved. */
export function goalOpen(p: Progress, puzzles: readonly string[]): boolean {
  return puzzles.every((id) => p.solved.includes(id))
}

/**
 * May one sail there: the route's islets are free, a far one takes a ticket from the pockets ('none': there is no
 * ticket). While the boat is under way (or one is there already) nobody boards: no second ticket goes ('busy').
 */
export function boarding(place: { ticket?: string }, count: (item: string) => number, sailing = false): 'free' | 'ticket' | 'none' | 'busy' {
  if (sailing) return 'busy'
  return !place.ticket ? 'free' : count(place.ticket) > 0 ? 'ticket' : 'none'
}
