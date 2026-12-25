/**
 * One IndexedDB database: opened when first asked for, and again whenever its connection is gone. Browsers close it by
 * themselves (an app back from the background on an iPhone, site data being cleared), and a closed one never comes back.
 */
export class Idb {
  private db?: Promise<IDBDatabase>

  constructor(
    private name: string,
    /** Makes the stores of a new database. */
    private make: (db: IDBDatabase) => void,
  ) {}

  /** One transaction: `fn` makes its requests at once, and the result of the one it gives back comes when all is done. */
  async run<T = void>(stores: string | string[], mode: IDBTransactionMode, fn: (tx: IDBTransaction) => IDBRequest | void): Promise<T> {
    let opened = this.open()
    let db = await opened
    let tx: IDBTransaction
    try {
      tx = db.transaction(stores, mode)
    } catch {
      // closed without a word: nothing was asked of it yet, so the same goes to a new one
      this.forget(opened)
      opened = this.open()
      db = await opened
      tx = db.transaction(stores, mode)
    }
    return new Promise((resolve, reject) => {
      const fail = (e?: Event) => {
        // it may be the connection that is lost, which not every browser says: the next one starts anew
        this.forget(opened)
        db.close()
        reject(tx.error ?? (e?.target as IDBRequest | null)?.error ?? new Error('the browser dropped the database transaction'))
      }
      tx.onerror = fail
      tx.onabort = fail
      const req = fn(tx)
      tx.oncomplete = () => resolve(req?.result as T)
    })
  }

  private forget(opened: Promise<IDBDatabase>): void {
    if (this.db === opened) this.db = undefined
  }

  private open(): Promise<IDBDatabase> {
    if (this.db) return this.db
    const p = new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(this.name, 1)
      req.onupgradeneeded = () => this.make(req.result)
      req.onsuccess = () => {
        const db = req.result
        db.onclose = () => this.forget(p)
        // another window wants it deleted or changed: it waits for this one to let go
        db.onversionchange = () => {
          this.forget(p)
          db.close()
        }
        resolve(db)
      }
      req.onerror = () => {
        this.forget(p)
        reject(req.error)
      }
    })
    this.db = p
    return p
  }
}
