import { Idb } from '../util/idb'

/** Mods the player installed: the files as they came, by path. */
export interface StoredMod {
  id: string
  files: Record<string, Uint8Array>
}

export interface ModStore {
  all(): Promise<StoredMod[]>
  put(mod: StoredMod): Promise<void>
  remove(id: string): Promise<void>
}

export class MemoryModStore implements ModStore {
  private mods = new Map<string, StoredMod>()
  async all() {
    return [...this.mods.values()].map((m) => structuredClone(m))
  }
  async put(mod: StoredMod) {
    this.mods.set(mod.id, structuredClone(mod))
  }
  async remove(id: string) {
    this.mods.delete(id)
  }
}

export class IndexedDbModStore implements ModStore {
  private db: Idb

  constructor(name = 'compulsive-living-mods') {
    this.db = new Idb(name, (db) => void db.createObjectStore('mods', { keyPath: 'id' }))
  }

  all(): Promise<StoredMod[]> {
    return this.db.run<StoredMod[]>('mods', 'readonly', (tx) => tx.objectStore('mods').getAll())
  }

  async put(mod: StoredMod): Promise<void> {
    await this.db.run('mods', 'readwrite', (tx) => tx.objectStore('mods').put(mod))
  }

  async remove(id: string): Promise<void> {
    await this.db.run('mods', 'readwrite', (tx) => tx.objectStore('mods').delete(id))
  }
}
