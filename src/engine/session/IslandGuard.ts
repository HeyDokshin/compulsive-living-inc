/**
 * One island, and maybe several windows of the game with it open. Each remembers which save of the island is its own
 * (the one it loaded or wrote last) and looks at the stored one before it writes: when another window has put its own
 * there, writing would lose what was played in it. The look comes before the write, never inside it: a save made as
 * the page closes has no time to wait for an answer (see `IndexedDbStorage.write`), so by then it must be known.
 * Knows nothing of the game (tested in tests/engine/session/island-guard.test.ts).
 */
import type { SaveData, SaveMeta } from '../save/format'
import type { SaveStorage } from '../save/storage'
import { createLogger } from '../util/log'
import { ISLAND_SLOT } from './oneIsland'

const log = createLogger('session')

/** Tells one save from another. Not by which is newer: a file or a swap may put an older one there. */
export const markOf = (m: SaveMeta): string => `${m.savedAt}:${m.createdAt}:${m.playTime}`

export class IslandGuard {
  /** The save this window has loaded or written last (null: none yet). */
  private known: string | null = null
  /** Saves of this window on their way, or failed so that nobody knows whether they got there. */
  private unsettled = new Set<string>()
  /** The island here was made to take the place of whatever is stored, and has not been saved yet. */
  private claimed = false
  /** Another window's island, found in the place of this one's. */
  private found: SaveMeta | null = null
  /** Something may have changed since the last look. */
  private doubtful = true
  /** Goes up with everything that makes an answer still on its way out of date. */
  private turn = 0
  /** Goes up with each island played in this window. */
  private era = 0
  private channel: BroadcastChannel | null = null

  constructor(private storage: () => SaveStorage) {}

  /** Another window's island, if the last look found one. */
  get other(): SaveMeta | null {
    return this.found
  }

  /** Nothing speaks against writing at once, without a look first. */
  get sure(): boolean {
    return !this.doubtful && !this.found
  }

  /** An island is played from now on: the one read from this save, or (null) one that has none. */
  adopt(meta: SaveMeta | null): void {
    this.known = meta && markOf(meta)
    this.unsettled.clear()
    this.claimed = false
    this.found = null
    this.era++
    this.doubt()
  }

  /** The player wants this island in the place of the stored one, whichever that is. */
  claim(): void {
    this.claimed = true
    this.turn++
  }

  /** The stored island may be another by now: ask before the next write. */
  doubt(): void {
    this.doubtful = true
    this.turn++
  }

  /**
   * Look at what is stored: another window's island, or null when this one may write. Nothing stored is nothing to
   * lose. A storage that cannot be read says nothing new.
   */
  async check(): Promise<SaveMeta | null> {
    let turn: number
    let there: SaveMeta | undefined
    try {
      do {
        turn = this.turn
        there = (await this.storage().list()).find((m) => m.slot === ISLAND_SLOT)
      } while (turn !== this.turn)
    } catch (e) {
      log.warn('could not look at the stored island:', e)
      return this.found
    }
    const mark = there && markOf(there)
    this.doubtful = false
    this.found = !there || !mark || this.claimed || mark === this.known || this.unsettled.has(mark) ? null : there
    return this.found
  }

  /** Store this window's island (the write is begun before this returns) and tell the others. */
  async write(data: SaveData): Promise<void> {
    const mark = markOf(data.meta)
    const { era } = this
    this.unsettled.add(mark)
    this.turn++
    try {
      await this.storage().write(data)
      if (era === this.era) this.settle(mark)
    } finally {
      this.turn++
    }
    this.tell()
  }

  /** A save got there: it is the known one, and those begun before it are no more. */
  private settle(mark: string): void {
    this.known = mark
    this.claimed = false
    this.found = null
    if (!this.unsettled.has(mark)) return
    for (const m of this.unsettled) {
      this.unsettled.delete(m)
      if (m === mark) return
    }
  }

  /** Other windows look at once when told; where they cannot be told they look by themselves now and then. */
  tell(): void {
    this.channel?.postMessage('stored')
  }

  /** Hear of other windows' saves. */
  listen(onStored: () => void): void {
    try {
      this.channel = new BroadcastChannel('compulsive-living:island')
      this.channel.onmessage = () => {
        this.doubt()
        onStored()
      }
    } catch {
      // no such thing here, or not for a page opened from a file
    }
  }

  close(): void {
    this.channel?.close()
    this.channel = null
  }
}
