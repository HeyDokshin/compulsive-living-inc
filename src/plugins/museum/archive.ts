/**
 * Living Memory Archive state (pure, island-scoped, tested in tests/plugins/museum/museum.test.ts).
 * Kept separate from the museum's `speciesId → donationDay` map so older saves load cleanly
 * without migrating or mutating the existing donation map.
 */
import { z, type RegistryEntry } from '@sdk'

export interface ArchiveEntryDef extends RegistryEntry {
  /** Catalog species ID (e.g. `expeditions:tide_goby`) whose donation unlocks this archive entry. */
  speciesId: string
  /** Display title in the Living Memory Archive. */
  title: string
  /** Curator's short archival note linking the specimen to island memory. */
  curatorNote: string
  /** Optional one-time reward claimed after unlocking. */
  reward: { bells: number }
}

export const ArchiveEntrySchema = z.looseObject({
  id: z.string(),
  speciesId: z.string(),
  title: z.string(),
  curatorNote: z.string(),
  reward: z.object({ bells: z.number().int().min(0).default(0) }).default({ bells: 0 }),
})

export interface ArchiveState {
  /** Stable archive entry ID → dayIndex when unlocked via museum donation. */
  unlocked: Record<string, number>
  /** Stable archive entry ID → dayIndex when its one-time reward was claimed. */
  claimed: Record<string, number>
}

export function freshArchive(): ArchiveState {
  return { unlocked: {}, claimed: {} }
}

/**
 * Safely restore archive state from a save payload.
 * Missing, null, or malformed fields (e.g. pre-Stage-32 island saves) default cleanly to empty maps.
 */
export function loadArchive(raw: unknown): ArchiveState {
  const out = freshArchive()
  if (!raw || typeof raw !== 'object') return out
  const r = raw as Record<string, unknown>
  if (r.unlocked && typeof r.unlocked === 'object') {
    for (const [k, v] of Object.entries(r.unlocked as Record<string, unknown>)) {
      if (typeof v === 'number' && Number.isFinite(v)) out.unlocked[k] = v
    }
  }
  if (r.claimed && typeof r.claimed === 'object') {
    for (const [k, v] of Object.entries(r.claimed as Record<string, unknown>)) {
      if (typeof v === 'number' && Number.isFinite(v)) out.claimed[k] = v
    }
  }
  return out
}

/**
 * Unlock any archive entries tied to `speciesId`.
 * Idempotent: already-unlocked entries are never returned twice.
 */
export function unlockForSpecies(state: ArchiveState, entries: readonly ArchiveEntryDef[], speciesId: string, dayIndex: number): ArchiveEntryDef[] {
  const newlyUnlocked: ArchiveEntryDef[] = []
  for (const entry of entries) {
    if (entry.speciesId !== speciesId) continue
    if (entry.id in state.unlocked) continue
    state.unlocked[entry.id] = dayIndex
    newlyUnlocked.push(entry)
  }
  return newlyUnlocked
}

/**
 * Ensure archive unlock state reflects already-donated species (e.g. loading an older save where
 * an expedition specimen was donated before the archive existed), without touching `claimed`.
 */
export function reconcileArchive(state: ArchiveState, entries: readonly ArchiveEntryDef[], donated: ReadonlyMap<string, number>): ArchiveEntryDef[] {
  const newlyUnlocked: ArchiveEntryDef[] = []
  for (const entry of entries) {
    const day = donated.get(entry.speciesId)
    if (day === undefined || entry.id in state.unlocked) continue
    state.unlocked[entry.id] = day
    newlyUnlocked.push(entry)
  }
  return newlyUnlocked
}

/**
 * Claim the one-time reward for an unlocked archive entry.
 * Idempotent: returns `{ claimed: false, bells: 0 }` if locked, unknown, or already claimed.
 */
export function claimArchiveReward(
  state: ArchiveState,
  entries: readonly ArchiveEntryDef[],
  entryId: string,
  dayIndex: number,
): { claimed: boolean; bells: number } {
  const entry = entries.find((e) => e.id === entryId)
  if (!entry) return { claimed: false, bells: 0 }
  if (!(entry.id in state.unlocked)) return { claimed: false, bells: 0 }
  if (entry.id in state.claimed) return { claimed: false, bells: 0 }
  state.claimed[entry.id] = dayIndex
  return { claimed: true, bells: entry.reward.bells }
}

/**
 * The entries opened so far, newest first (by the day opened, then by their order in the archive): what the
 * archive showcase in the hall shows, one per cell. Fills and returns `out`, so a cached array can be reused.
 */
export function newestOpened(state: ArchiveState, entries: readonly ArchiveEntryDef[], out: ArchiveEntryDef[] = []): ArchiveEntryDef[] {
  out.length = 0
  for (const e of entries) if (e.id in state.unlocked) out.push(e)
  const at = (e: ArchiveEntryDef) => entries.indexOf(e)
  return out.sort((a, b) => state.unlocked[b.id]! - state.unlocked[a.id]! || at(b) - at(a))
}
