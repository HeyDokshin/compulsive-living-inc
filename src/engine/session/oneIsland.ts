/**
 * One profile, one island (stage 29). The island lives in a single save, `ISLAND_SLOT`. Older
 * versions had several slots: those islands are never deleted silently. On start, if the island's
 * own place is empty, the most recently played old island moves into it; the rest stay listed as
 * "islands from older versions" until the player downloads, swaps in or deletes them.
 * Pure orchestration over a `SaveStorage` (tested in tests/engine/save/save.test.ts).
 */
import type { SaveData, SaveMeta } from '../save/format'
import type { SaveStorage } from '../save/storage'

/** Where the one island is kept (the first slot of older versions, so most saves stay where they are). */
export const ISLAND_SLOT = 'slot1'

/** Where the island is copied as it was read, when part of it would not load (one copy: the latest such load). */
export const BACKUP_SLOT = 'unread-backup'

/**
 * Keep the island as it was read, beside the island itself: listed with the islands of older versions, so it can
 * be downloaded or swapped back in. Whatever the game then writes over the island, this is what was there.
 */
export async function keepBackup(storage: SaveStorage, save: SaveData): Promise<void> {
  await storage.write({ ...save, meta: { ...save.meta, slot: BACKUP_SLOT, name: `${save.meta.name} (копия до загрузки)` } })
}

/** Islands left in the slots of older versions, newest first. */
export async function extraIslands(storage: SaveStorage): Promise<SaveMeta[]> {
  return (await storage.list()).filter((m) => m.slot !== ISLAND_SLOT).sort((a, b) => b.savedAt - a.savedAt)
}

/** Move a save to another slot (written before the old one is removed: nothing is lost if it fails halfway). */
async function move(storage: SaveStorage, from: string, to: string): Promise<void> {
  const data = await storage.read(from)
  if (!data) throw new Error(`slot "${from}" is empty`)
  data.meta = { ...data.meta, slot: to }
  await storage.write(data)
  await storage.remove(from)
}

/**
 * The one-time migration: when there is no island in `ISLAND_SLOT` but older slots hold some, the
 * most recently played one becomes the island. Returns its name (null: nothing to do).
 */
export async function settleIsland(storage: SaveStorage): Promise<string | null> {
  if (await storage.read(ISLAND_SLOT)) return null
  const newest = (await extraIslands(storage))[0]
  if (!newest) return null
  await move(storage, newest.slot, ISLAND_SLOT)
  return newest.name
}

/**
 * Play an island from an older version instead: the two trade places, so the current island becomes
 * the old one (still listed, still downloadable) and nothing is lost.
 */
export async function swapIsland(storage: SaveStorage, slot: string): Promise<void> {
  if (slot === ISLAND_SLOT) return
  const theirs = await storage.read(slot)
  if (!theirs) throw new Error(`slot "${slot}" is empty`)
  const mine = await storage.read(ISLAND_SLOT)
  await storage.write({ ...theirs, meta: { ...theirs.meta, slot: ISLAND_SLOT } })
  if (mine) await storage.write({ ...mine, meta: { ...mine.meta, slot } })
  else await storage.remove(slot)
}

/** A file name for a downloaded copy: the island's name and the day. */
export function backupName(meta: Pick<SaveMeta, 'name' | 'savedAt'>): string {
  const d = new Date(meta.savedAt)
  const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  const name = meta.name.replace(/[\\/:*?"<>|\s]+/g, '-').replace(/^-+|-+$/g, '') || 'island'
  return `compulsive-living-${name}-${day}.json`
}
