import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { IndexedDbModStore } from '../../../src/engine/mods/ModStore'
import type { SaveData } from '../../../src/engine/save/format'
import { IndexedDbStorage } from '../../../src/engine/save/storage'
import { fakeIdb } from '../../helpers/fakeIdb'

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

describe('the browser closes the database under the game (an app back from the background)', () => {
  let idb: ReturnType<typeof fakeIdb>
  beforeEach(() => {
    idb = fakeIdb()
    vi.stubGlobal('indexedDB', idb.api)
  })
  afterEach(() => void vi.unstubAllGlobals())
  const save = (playTime: number) => ({ meta: { slot: 'island', savedAt: 1, playTime } }) as SaveData

  for (const told of [true, false])
    it(`the next save, reading and removing open it again (${told ? 'told' : 'not told'} of the closing)`, async () => {
      const s = new IndexedDbStorage()
      await s.write(save(1))
      idb.drop(told)
      await s.write(save(2))
      idb.drop(told)
      expect((await s.read('island'))?.meta.playTime).toBe(2)
      idb.drop(told)
      expect(await s.list()).toHaveLength(1)
      idb.drop(told)
      await s.remove('island')
      expect(await s.list()).toEqual([])
      expect(idb.connections).toHaveLength(5)
    })

  it('several saves go in together or not at all', async () => {
    const s = new IndexedDbStorage()
    const old = (slot: string, playTime: number) => ({ meta: { slot, savedAt: 1, playTime } }) as SaveData
    await s.write(old('island', 1), old('slot2', 2))
    expect(await s.list()).toHaveLength(2)
    idb.failNext()
    await expect(s.write(old('island', 2), old('slot2', 1))).rejects.toThrow()
    expect((await s.read('island'))?.meta.playTime).toBe(1)
    expect((await s.read('slot2'))?.meta.playTime).toBe(2)
  })

  it('a save that failed is an error once: the one after it goes over a new connection', async () => {
    const s = new IndexedDbStorage()
    await s.write(save(1))
    idb.failNext()
    await expect(s.write(save(2))).rejects.toThrow(/server lost/)
    await s.write(save(3))
    expect((await s.read('island'))?.meta.playTime).toBe(3)
    expect(idb.connections).toHaveLength(2)
  })

  it('lets go when another window wants the database deleted or changed', async () => {
    const s = new IndexedDbStorage()
    await s.write(save(1))
    idb.connections[0]!.onversionchange?.()
    expect(idb.connections[0]!.closed).toBe(true)
    await s.write(save(2))
    expect((await s.read('island'))?.meta.playTime).toBe(2)
  })

  it('the same for the installed mods', async () => {
    const s = new IndexedDbModStore()
    await s.put({ id: 'bees', files: {} })
    idb.drop(false)
    await s.put({ id: 'ants', files: {} })
    expect((await s.all()).map((m) => m.id)).toEqual(['bees', 'ants'])
  })
})
