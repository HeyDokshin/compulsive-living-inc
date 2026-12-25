/** Several windows with one island: each knows when the stored island is no longer its own — and never thinks so wrongly. */
import { describe, expect, it, vi } from 'vitest'
import type { SaveData, SaveMeta } from '../../../src/engine/save/format'
import { MemoryStorage } from '../../../src/engine/save/storage'
import { IslandGuard } from '../../../src/engine/session/IslandGuard'
import { ISLAND_SLOT } from '../../../src/engine/session/oneIsland'

const save = (savedAt: number, over: Partial<SaveMeta> = {}) =>
  ({ meta: { slot: ISLAND_SLOT, name: 'Home', createdAt: 1, savedAt, playTime: savedAt, ...over } }) as SaveData
const windows = async (n: number, storage = new MemoryStorage()) => {
  await storage.write(save(10))
  const guards = Array.from({ length: n }, () => {
    const g = new IslandGuard(() => storage)
    g.adopt(save(10).meta)
    return g
  })
  await Promise.all(guards.map((g) => g.check()))
  return { storage, guards }
}

describe('whose the stored island is', () => {
  it('its own, as loaded and as written; another window’s once that one has written', async () => {
    const { guards } = await windows(2)
    const [a, b] = guards as [IslandGuard, IslandGuard]
    expect(await a.check()).toBeNull()
    await a.write(save(20))
    expect(await a.check()).toBeNull()
    expect(a.sure).toBe(true)
    expect(await b.check()).toMatchObject({ savedAt: 20 })
    expect(b.sure).toBe(false)
    // that one loaded, it is the other way round
    b.adopt(save(20).meta)
    expect(await b.check()).toBeNull()
    await b.write(save(30))
    expect(await a.check()).toMatchObject({ savedAt: 30 })
  })

  it('one that is older by the clock is another island all the same (taken from a file, a clock set back)', async () => {
    const { storage, guards } = await windows(1)
    await storage.write(save(5))
    expect(await guards[0]!.check()).toMatchObject({ savedAt: 5 })
  })

  it('with nothing stored there is nothing to write over: a new island’s first save, or a storage that was cleared', async () => {
    const { storage, guards } = await windows(1)
    await storage.remove(ISLAND_SLOT)
    expect(await guards[0]!.check()).toBeNull()
    const fresh = new IslandGuard(() => new MemoryStorage())
    fresh.adopt(null)
    expect(await fresh.check()).toBeNull()
  })

  it('an island nobody knew of when this one began is not written over — unless this one was made to take its place', async () => {
    const { guards } = await windows(1)
    const [g] = guards as [IslandGuard]
    g.adopt(null)
    expect(g.sure).toBe(false)
    expect(await g.check()).toMatchObject({ savedAt: 10 })
    g.adopt(null)
    g.claim()
    expect(await g.check()).toBeNull()
    await g.write(save(20))
    expect(await g.check()).toBeNull()
  })
})

describe('no false alarms', () => {
  it('looks while its own saves are on their way, one after another', async () => {
    const { storage, guards } = await windows(1)
    const [g] = guards as [IslandGuard]
    const looks: Array<Promise<unknown>> = []
    // every step of a save and of a look takes a while of its own
    const slow = <T>(v: Promise<T>, ms: number) => new Promise<T>((ok) => setTimeout(() => void v.then(ok), ms))
    const { write, list } = storage
    storage.write = (...s) => slow(write.apply(storage, s), 3)
    storage.list = () => slow(list.call(storage), 2)
    const saves: Array<Promise<void>> = []
    for (let i = 0; i < 20; i++) {
      saves.push(g.write(save(20 + i)))
      looks.push(g.check())
      await new Promise((r) => setTimeout(r, 1))
    }
    await Promise.all(saves)
    expect(await Promise.all(looks)).toEqual(looks.map(() => null))
    expect(await g.check()).toBeNull()
  })

  it('a save told to have failed that got there all the same is its own', async () => {
    const { storage, guards } = await windows(1)
    const [g] = guards as [IslandGuard]
    const write = storage.write.bind(storage)
    storage.write = async (...s) => {
      await write(...s)
      throw new Error('connection lost')
    }
    await expect(g.write(save(20))).rejects.toThrow()
    expect(await g.check()).toBeNull()
  })

  it('a storage that cannot be read says nothing of others: saving goes on as it was', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { storage, guards } = await windows(1)
    const [g] = guards as [IslandGuard]
    storage.list = () => Promise.reject(new Error('gone'))
    g.doubt()
    expect(await g.check()).toBeNull()
    expect(g.sure).toBe(false) // it has not looked: a closing page asks first
  })
})

describe('two windows at once', () => {
  it('both save in the same moment: the one written over knows, and does not write back', async () => {
    const { storage, guards } = await windows(2)
    const [a, b] = guards as [IslandGuard, IslandGuard]
    expect(await Promise.all([a.check(), b.check()])).toEqual([null, null])
    await Promise.all([a.write(save(20)), b.write(save(21))])
    expect((await storage.read(ISLAND_SLOT))!.meta.savedAt).toBe(21)
    expect(await a.check()).toMatchObject({ savedAt: 21 })
    expect(await b.check()).toBeNull()
  })

  it('a window is told of another’s save, and of one it can only look for itself', async () => {
    const { guards } = await windows(2)
    const [a, b] = guards as [IslandGuard, IslandGuard]
    const told = new Promise<void>((r) => b.listen(r))
    a.listen(() => {})
    await a.write(save(20))
    await told
    expect(b.sure).toBe(false) // from that moment on nothing is written without asking
    expect(await b.check()).toMatchObject({ savedAt: 20 })
    a.close()
    b.close()
  })

  it('works where windows cannot be told (no BroadcastChannel, or one that may not be opened)', async () => {
    const refused = vi.fn(() => {
      throw new Error('SecurityError')
    })
    for (const channel of [undefined, refused]) {
      vi.stubGlobal('BroadcastChannel', channel)
      const { guards } = await windows(2)
      const [a, b] = guards as [IslandGuard, IslandGuard]
      a.listen(() => {})
      await a.write(save(20))
      expect(await b.check()).toMatchObject({ savedAt: 20 })
      vi.unstubAllGlobals()
    }
  })
})
