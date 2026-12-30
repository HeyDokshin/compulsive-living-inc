/** Save file format. Bump SAVE_FORMAT and add a migration in migrations.ts when it changes. */
export const SAVE_FORMAT = 4

export interface SaveMeta {
  slot: string
  name: string
  /** The player's name (saves before 0.11 have none). */
  player?: string
  createdAt: number
  savedAt: number
  /** Seconds of play. */
  playTime: number
  seed: number
  /** Mods that were on (saves before 0.12 have none). */
  mods?: Array<{ id: string; name: string; version: string }>
  /** A new island whose first day has not begun: it was left before its title closed (`session:created` is still to come). */
  begin?: { intro: boolean }
  /** Game build that wrote it (package version). */
  gameVersion: string
}

export interface SavedWorld {
  /** World shape (seed, chunks, height) — applied before generating. */
  config: Record<string, unknown>
  /** Block ids by saved number (0 = air). */
  palette: string[]
  chunksX: number
  chunksZ: number
  height: number
  /** All chunks, run-length encoded: [value, run, value, run, …]. */
  voxels: Uint32Array
}

export interface SavedEntity {
  components: Record<string, unknown>
  /**
   * Versions its components were written in, where they differ from the save's own table (`SaveData.components`):
   * an entity that could not be read is kept as it was, while the rest of the save moves on.
   */
  versions?: Record<string, number>
}

export interface SavedPlugin {
  version: number
  data: unknown
}

export interface SaveData {
  format: number
  meta: SaveMeta
  world: SavedWorld
  entities: SavedEntity[]
  /** The version each kind of component was written in (one not listed: 1). */
  components: Record<string, number>
  plugins: Record<string, SavedPlugin>
}
