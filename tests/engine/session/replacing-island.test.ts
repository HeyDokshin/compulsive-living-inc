/** Another island is put in the place of the one played here: a save made meanwhile, at whatever moment, does not go over it. */
import { beforeEach, expect, it, vi } from 'vitest'
import type { Game } from '../../../src/engine/Game'
import { orQuiet } from '../../../src/engine/headless/quiet'
import { saveToJson } from '../../../src/engine/save/codec'
import { SAVE_FORMAT, type SaveData, type SaveMeta } from '../../../src/engine/save/format'
import { MemoryStorage, type SaveStorage } from '../../../src/engine/save/storage'
import { ISLAND_SLOT } from '../../../src/engine/session/oneIsland'
import { SessionManager } from '../../../src/engine/session/SessionManager'

const save = (meta: Partial<SaveMeta>): SaveData => ({
  format: SAVE_FORMAT,
  meta: { slot: ISLAND_SLOT, name: '', createdAt: 1, savedAt: 1, playTime: 0, seed: 1, gameVersion: '', ...meta },
  world: { config: {}, palette: ['air'], chunksX: 1, chunksZ: 1, height: 1, voxels: new Uint32Array([0]) },
  entities: [],
  components: {},
  plugins: {},
})

/** Answers one request at a time, in the order they came, and only when told to: as slow as the test needs. */
class SlowStorage implements SaveStorage {
  readonly kept = new MemoryStorage()
  private queue: (() => Promise<void>)[] = []
  private ask<T>(what: () => Promise<T>): Promise<T> {
    return new Promise((done, fail) => this.queue.push(() => what().then(done, fail)))
  }
  list = () => this.ask(() => this.kept.list())
  read = (slot: string) => this.ask(() => this.kept.read(slot))
  write = (...saves: [SaveData, ...SaveData[]]) => this.ask(() => this.kept.write(...saves))
  remove = (slot: string) => this.ask(() => this.kept.remove(slot))
  /** The next answer, and all that follows from it up to the next question. False: nothing was asked. */
  async answer(): Promise<boolean> {
    const next = this.queue.shift()
    await next?.()
    await new Promise((r) => setTimeout(r, 0))
    return !!next
  }
}

beforeEach(() => void vi.spyOn(console, 'log').mockImplementation(() => {}))

/** «Home» is played and saved, «Older» waits in another slot. */
async function playing() {
  const game = orQuiet({ title: { visible: { value: false } }, ui: orQuiet({ cover: { value: null } }), mods: { active: () => [] }, worldConfig: { seed: 1 } })
  const sessions = new SessionManager(game as unknown as Game)
  const storage = new SlowStorage()
  sessions.storage = storage
  sessions.session = { ...sessions.session, name: 'Home', demo: false }
  sessions.saves.collect = (meta) => save(meta)
  await storage.kept.write(save({ slot: 'slot2', name: 'Older' }))
  const first = sessions.save()
  while (await storage.answer());
  expect(await first).toMatchObject({ name: 'Home' })
  return { sessions, storage }
}

const ways: [string, (s: SessionManager) => Promise<void>, Record<string, string>][] = [
  ['swapped in', (s) => s.swapIn('slot2'), { [ISLAND_SLOT]: 'Older', slot2: 'Home' }],
  ['taken from a file', (s) => s.replaceFromFile(saveToJson(save({ name: 'File' }))), { [ISLAND_SLOT]: 'File', slot2: 'Older' }],
]
for (const [how, put, after] of ways)
  for (const closing of [false, true])
    it(`an island ${how} stays, whenever ${closing ? 'the page is hidden' : 'a save is made'} meanwhile`, async () => {
      // (`late` answers after the one is begun the other is; below nought: the save is the first)
      for (let late = -2; late < 10; late++) {
        const { sessions, storage } = await playing()
        const begin = [() => put(sessions), () => sessions.save(closing)]
        if (late < 0) begin.reverse()
        const one = begin[0]!()
        for (let i = 0; i < (late < 0 ? -late - 1 : late); i++) await storage.answer()
        const two = begin[1]!()
        while (await storage.answer());
        await Promise.all([one, two])
        const names = Object.fromEntries((await storage.kept.list()).map((m) => [m.slot, m.name]))
        expect(names, `${late} answers late`).toEqual(after)
      }
    })
