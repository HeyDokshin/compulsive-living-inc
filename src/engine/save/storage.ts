import { Idb } from '../util/idb'
import type { SaveData, SaveMeta } from './format'

/** Where saves live. IndexedDB in the browser, memory in tests. */
export interface SaveStorage {
  list(): Promise<SaveMeta[]>
  read(slot: string): Promise<SaveData | null>
  write(data: SaveData): Promise<void>
  remove(slot: string): Promise<void>
}

export class MemoryStorage implements SaveStorage {
  private saves = new Map<string, SaveData>()
  async list() {
    return [...this.saves.values()].map((s) => structuredClone(s.meta))
  }
  async read(slot: string) {
    const s = this.saves.get(slot)
    return s ? structuredClone(s) : null
  }
  async write(data: SaveData) {
    this.saves.set(data.meta.slot, structuredClone(data))
  }
  async remove(slot: string) {
    this.saves.delete(slot)
  }
}

/** Two object stores: small `meta` (for listing) and full `data`. */
export class IndexedDbStorage implements SaveStorage {
  private db: Idb

  constructor(name = 'compulsive-living') {
    this.db = new Idb(name, (db) => {
      db.createObjectStore('meta', { keyPath: 'slot' })
      db.createObjectStore('data', { keyPath: 'meta.slot' })
    })
  }

  async list(): Promise<SaveMeta[]> {
    const metas = await this.db.run<SaveMeta[]>('meta', 'readonly', (tx) => tx.objectStore('meta').getAll())
    return metas.sort((a, b) => b.savedAt - a.savedAt)
  }

  async read(slot: string): Promise<SaveData | null> {
    return (await this.db.run<SaveData | undefined>('data', 'readonly', (tx) => tx.objectStore('data').get(slot))) ?? null
  }

  write(data: SaveData): Promise<void> {
    return this.db.run(['meta', 'data'], 'readwrite', (tx) => {
      tx.objectStore('meta').put(data.meta)
      tx.objectStore('data').put(data)
      // said outright: a page closing now would drop a transaction still waiting for more requests
      tx.commit()
    })
  }

  remove(slot: string): Promise<void> {
    return this.db.run(['meta', 'data'], 'readwrite', (tx) => {
      tx.objectStore('meta').delete(slot)
      tx.objectStore('data').delete(slot)
    })
  }
}
