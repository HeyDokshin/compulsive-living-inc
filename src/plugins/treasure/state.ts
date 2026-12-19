/**
 * Buried treasure location state (HEY-56).
 *
 * Discovery is attached to a stable `locationId` in the island-scoped save,
 * completely independent of shovel hole records (`tools:holes`) which can be
 * refilled at any time. Switching to another island loads that island's own
 * save slot, so discoveries never leak across islands even at identical coordinates.
 */
import { z } from '@sdk'

/** The treasure plugin's config. */
export const TreasureConfig = z.object({
  /** Treasure is buried at least this many cells in from the island's edge. */
  edgeMargin: z.number().int().min(0).max(30).default(4).meta({ label: 'edge margin (cells)', step: 1 }),
})

export const TreasureLocationSchema = z.object({
  id: z.string(),
  title: z.string(),
  itemId: z.string(),
  count: z.number().int().min(1).default(1),
  bells: z.number().int().min(0).default(0),
  offsetX: z.number().int(),
  offsetZ: z.number().int(),
})
export type TreasureLocationDef = z.infer<typeof TreasureLocationSchema>

export interface TreasureDiscovery {
  locationId: string
  day: number
  x: number
  z: number
}

export interface TreasureState {
  discovered: Record<string, TreasureDiscovery>
  /** The island cell each marker was put in (ground found near its location, once): it stays there. */
  placed: Record<string, { x: number; z: number }>
}

export const freshTreasureState = (): TreasureState => ({
  discovered: {},
  placed: {},
})

/** Version 1 did not remember where markers stood: they are checked against the island and put right. */
export const migrateTreasureState = (data: unknown): TreasureState => ({ ...loadTreasureState(data), placed: {} })

/** Load persisted treasure state safely; older saves with no data produce zero discoveries. */
export function loadTreasureState(data: unknown): TreasureState {
  const out = freshTreasureState()
  if (!data || typeof data !== 'object') return out
  const placed = (data as Partial<TreasureState>).placed
  if (placed && typeof placed === 'object') {
    for (const [id, cell] of Object.entries(placed)) {
      if (cell && typeof cell.x === 'number' && typeof cell.z === 'number') out.placed[id] = { x: Math.floor(cell.x), z: Math.floor(cell.z) }
    }
  }
  const raw = (data as Partial<TreasureState>).discovered
  if (!raw || typeof raw !== 'object') return out
  for (const [id, entry] of Object.entries(raw)) {
    if (!entry || typeof entry !== 'object') continue
    const e = entry as Partial<TreasureDiscovery>
    if (typeof e.day !== 'number' || typeof e.x !== 'number' || typeof e.z !== 'number') continue
    const locationId = typeof e.locationId === 'string' ? e.locationId : id
    out.discovered[locationId] = {
      locationId,
      day: Math.floor(e.day),
      x: Math.floor(e.x),
      z: Math.floor(e.z),
    }
  }
  return out
}

/** Deterministic integer surface coordinates for a treasure location on an island of size (sizeX, sizeZ), `margin` cells in from the edge. */
export function resolveLocationCoords(def: TreasureLocationDef, sizeX: number, sizeZ: number, margin: number): { x: number; z: number } {
  const minX = margin
  const maxX = Math.max(minX, sizeX - 1 - margin)
  const minZ = margin
  const maxZ = Math.max(minZ, sizeZ - 1 - margin)
  const cx = Math.floor(sizeX / 2)
  const cz = Math.floor(sizeZ / 2)
  return {
    x: Math.max(minX, Math.min(maxX, cx + def.offsetX)),
    z: Math.max(minZ, Math.min(maxZ, cz + def.offsetZ)),
  }
}

export const isTreasureDiscovered = (state: TreasureState, locationId: string): boolean => locationId in state.discovered

export const undiscoveredLocations = (state: TreasureState, defs: readonly TreasureLocationDef[]): TreasureLocationDef[] =>
  defs.filter((d) => !isTreasureDiscovered(state, d.id))

export type DiscoverResult =
  | { discovered: true; alreadyFound: false; record: TreasureDiscovery; reward: { itemId: string; count: number; bells: number } }
  | { discovered: false; alreadyFound: true }

/** Record discovery of a buried treasure location by stable ID (idempotent: never re-awards). */
export function discoverTreasure(state: TreasureState, def: TreasureLocationDef, coords: { x: number; z: number }, day: number): DiscoverResult {
  if (isTreasureDiscovered(state, def.id)) return { discovered: false, alreadyFound: true }
  const record: TreasureDiscovery = {
    locationId: def.id,
    day: Math.floor(day),
    x: Math.floor(coords.x),
    z: Math.floor(coords.z),
  }
  state.discovered[def.id] = record
  return {
    discovered: true,
    alreadyFound: false,
    record,
    reward: { itemId: def.itemId, count: def.count, bells: def.bells },
  }
}
