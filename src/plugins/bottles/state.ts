/**
 * Shore recipe bottles state (HEY-59).
 *
 * Unique recipe handling is keyed by `recipeId` in an island-scoped save slot.
 * Unopened shore bottles persist across reloads; missed bottles transition to `'missed'`
 * and remain recoverable across reloads. Opening or recovering a bottle checks both
 * `book.knows(recipeId)` and `book.cardOf(recipeId)` so an already-known recipe or a
 * repeat recovery attempt never grants duplicate recipes or duplicate recipe cards.
 */
import { z } from '@sdk'

export const BottlePoolEntrySchema = z.object({
  id: z.string(),
  recipeId: z.string(),
  sender: z.string(),
  note: z.string(),
})
export type BottlePoolEntry = z.infer<typeof BottlePoolEntrySchema>

export type BottleStatus = 'shore' | 'missed' | 'claimed'

export interface BottleRecord {
  recipeId: string
  entryId: string
  day: number
  x: number
  z: number
  status: BottleStatus
  claimedDay?: number
}

export interface BottleState {
  lastSpawnDay: number
  /** Keyed by `recipeId` so every unique recipe has at most one shore-bottle opportunity. */
  records: Record<string, BottleRecord>
}

export interface RecipeBookLike {
  knows(recipeId: string): boolean
  learn(recipeId: string): boolean
  cardOf(recipeId: string): string
}

export interface CardInventoryLike {
  count(itemId: string): number
}

export const freshBottleState = (): BottleState => ({
  lastSpawnDay: -1,
  records: {},
})

/** Load persisted shore bottle state safely (legacy saves with no bottle state load cleanly). */
export function loadBottleState(data: unknown): BottleState {
  const out = freshBottleState()
  if (!data || typeof data !== 'object') return out
  const d = data as Partial<BottleState>
  if (typeof d.lastSpawnDay === 'number' && Number.isFinite(d.lastSpawnDay)) out.lastSpawnDay = Math.floor(d.lastSpawnDay)
  if (d.records && typeof d.records === 'object') {
    for (const [key, raw] of Object.entries(d.records)) {
      if (!raw || typeof raw !== 'object') continue
      const r = raw as Partial<BottleRecord>
      const recipeId = typeof r.recipeId === 'string' ? r.recipeId : key
      if (typeof r.entryId !== 'string') continue
      const status: BottleStatus = r.status === 'claimed' || r.status === 'missed' || r.status === 'shore' ? r.status : 'missed'
      out.records[recipeId] = {
        recipeId,
        entryId: r.entryId,
        day: typeof r.day === 'number' ? Math.floor(r.day) : 0,
        x: typeof r.x === 'number' ? Math.floor(r.x) : 4,
        z: typeof r.z === 'number' ? Math.floor(r.z) : 4,
        status,
        ...(status === 'claimed' && typeof r.claimedDay === 'number' ? { claimedDay: Math.floor(r.claimedDay) } : {}),
      }
    }
  }
  return out
}

/**
 * Wash up a new recipe bottle on the shore for the next unlearned, unrecorded recipe.
 * Any older unopened `'shore'` bottle from a previous day is moved to `'missed'` so it stays recoverable.
 */
export function washUpBottle(
  state: BottleState,
  pool: readonly BottlePoolEntry[],
  knows: (recipeId: string) => boolean,
  coords: { x: number; z: number },
  day: number,
): BottleRecord | null {
  for (const existing of Object.values(state.records)) {
    if (existing.status === 'shore' && existing.day < day) existing.status = 'missed'
  }
  const next = pool.find((e) => !knows(e.recipeId) && !(e.recipeId in state.records))
  if (!next) return null
  const rec: BottleRecord = {
    recipeId: next.recipeId,
    entryId: next.id,
    day: Math.floor(day),
    x: Math.floor(coords.x),
    z: Math.floor(coords.z),
    status: 'shore',
  }
  state.records[next.recipeId] = rec
  state.lastSpawnDay = Math.floor(day)
  return rec
}

/** Mark an unopened shore bottle as missed (remains recoverable across reloads). */
export function markBottleMissed(state: BottleState, recipeId: string): boolean {
  const rec = state.records[recipeId]
  if (!rec || rec.status !== 'shore') return false
  rec.status = 'missed'
  return true
}

/** Bottles currently sitting unopened on the shore. */
export function shoreBottles(state: BottleState): BottleRecord[] {
  return Object.values(state.records)
    .filter((r) => r.status === 'shore')
    .sort((a, b) => a.day - b.day || a.recipeId.localeCompare(b.recipeId))
}

/** Missed bottles waiting to be recovered (excludes already-claimed records). */
export function recoverableBottles(state: BottleState): BottleRecord[] {
  return Object.values(state.records)
    .filter((r) => r.status === 'missed')
    .sort((a, b) => a.day - b.day || a.recipeId.localeCompare(b.recipeId))
}

export type OpenBottleResult =
  | { ok: true; record: BottleRecord; cardId: string; hadCardInInventory: boolean }
  | { ok: false; reason: 'not_found' | 'already_claimed' | 'already_known'; cardId?: string }

/**
 * Open a shore or recovered bottle and learn its unique recipe.
 * Uses `book.knows`, `book.learn`, and `book.cardOf` so:
 * - Already-claimed bottles never grant again.
 * - Recipes already known before pickup are marked resolved without granting or duplicating cards.
 * - Learning succeeds at most once per unique `recipeId`.
 */
export function openBottle(state: BottleState, recipeId: string, day: number, book: RecipeBookLike, inventory?: CardInventoryLike): OpenBottleResult {
  const rec = state.records[recipeId]
  if (!rec) return { ok: false, reason: 'not_found' }
  if (rec.status === 'claimed') return { ok: false, reason: 'already_claimed' }

  const cardId = book.cardOf(recipeId)
  if (book.knows(recipeId)) {
    rec.status = 'claimed'
    rec.claimedDay = Math.floor(day)
    return { ok: false, reason: 'already_known', cardId }
  }

  const hadCardInInventory = inventory ? inventory.count(cardId) > 0 : false
  if (!book.learn(recipeId)) {
    rec.status = 'claimed'
    rec.claimedDay = Math.floor(day)
    return { ok: false, reason: 'already_known', cardId }
  }

  rec.status = 'claimed'
  rec.claimedDay = Math.floor(day)
  return { ok: true, record: rec, cardId, hadCardInInventory }
}
