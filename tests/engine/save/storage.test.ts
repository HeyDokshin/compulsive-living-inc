import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SaveData } from '../../../src/engine/save/format'
import { IndexedDbStorage } from '../../../src/engine/save/storage'

afterEach(() => vi.unstubAllGlobals())

describe('saving to the browser', () => {
  it('commits at once: a page closing right after would drop a transaction left open', async () => {
    const calls: string[] = []
    const db = {
      transaction: () => {
        const tx = {
          oncomplete: () => {},
          objectStore: (name: string) => ({ put: () => calls.push(`put ${name}`) }),
          commit: () => {
            calls.push('commit')
            queueMicrotask(() => tx.oncomplete())
          },
        }
        return tx
      },
    }
    const req = { result: db, onsuccess: () => {} }
    vi.stubGlobal('indexedDB', { open: () => (queueMicrotask(() => req.onsuccess()), req) })
    await new IndexedDbStorage().write({ meta: { slot: 'island' } } as SaveData)
    expect(calls).toEqual(['put meta', 'put data', 'commit'])
  })
})
