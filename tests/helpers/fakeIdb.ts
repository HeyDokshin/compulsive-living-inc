/**
 * An IndexedDB small enough to break: databases that live on in `kept`, connections that the browser can close under
 * the game (`drop`), and transactions that can fail (`failNext`). All stores are keyed by the path they were made with.
 */
type Listener = ((e?: unknown) => void) | null

export function fakeIdb() {
  const kept = new Map<string, Map<string, { keyPath: string; rows: Map<unknown, unknown> }>>()
  const connections: Connection[] = []
  let failing = 0
  const keyOf = (row: unknown, path: string) => path.split('.').reduce((o, k) => (o as Record<string, unknown>)[k], row)

  class Connection {
    closed = false
    onclose: Listener = null
    onversionchange: Listener = null
    constructor(private stores: Map<string, { keyPath: string; rows: Map<unknown, unknown> }>) {}
    readonly objectStoreNames = { contains: (name: string) => this.stores.has(name) }
    createObjectStore = (name: string, { keyPath }: { keyPath: string }) => void this.stores.set(name, { keyPath, rows: new Map() })
    close() {
      this.closed = true
    }
    transaction(_names: unknown, mode = 'readonly') {
      if (this.closed) throw new DOMException('The database connection is closing.', 'InvalidStateError')
      const work: Array<() => void> = []
      const tx = { oncomplete: null as Listener, onerror: null as Listener, onabort: null as Listener, error: null as Error | null, commit() {}, objectStore }
      const stores = this.stores
      const fails = mode === 'readwrite' && failing > 0
      if (fails) failing--
      function objectStore(name: string) {
        const store = stores.get(name)!
        const request = (result: () => unknown) => {
          const req = { result: undefined as unknown, onsuccess: null as Listener, onerror: null as Listener }
          work.push(() => {
            req.result = result()
            req.onsuccess?.()
          })
          return req
        }
        return {
          put: (row: unknown) => {
            const copy = structuredClone(row)
            return request(() => void store.rows.set(keyOf(copy, store.keyPath), copy))
          },
          get: (key: unknown) => request(() => structuredClone(store.rows.get(key))),
          getAll: () => request(() => structuredClone([...store.rows.values()])),
          delete: (key: unknown) => request(() => void store.rows.delete(key)),
        }
      }
      setTimeout(() => {
        if (fails) {
          tx.error = new DOMException('Connection to Indexed Database server lost. Refresh the page to try again', 'UnknownError')
          return tx.onabort?.()
        }
        for (const step of work) step()
        tx.oncomplete?.()
      })
      return tx
    }
  }

  return {
    connections,
    /** The browser closes every open connection by itself (told to whoever listens). */
    drop(tell = true): void {
      for (const c of connections) {
        if (c.closed) continue
        c.closed = true
        if (tell) c.onclose?.()
      }
    },
    /** The next so many writing transactions are undone with an error. */
    failNext(n = 1): void {
      failing = n
    },
    api: {
      open(name: string) {
        const req = { result: undefined as unknown, onupgradeneeded: null as Listener, onsuccess: null as Listener, onerror: null as Listener }
        setTimeout(() => {
          const fresh = !kept.has(name)
          if (fresh) kept.set(name, new Map())
          const db = new Connection(kept.get(name)!)
          connections.push(db)
          req.result = db
          if (fresh) req.onupgradeneeded?.()
          req.onsuccess?.()
        })
        return req
      },
    },
  }
}
