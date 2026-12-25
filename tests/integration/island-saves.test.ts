/** The real game's saves, all plugins loaded: what the player does with islands never loses one. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { GamePlugin } from '../../src/engine/Game'
import { headless, type HeadlessGame } from '../../src/engine/headless/HeadlessGame'
import type { SaveData } from '../../src/engine/save/format'
import { BACKUP_SLOT, ISLAND_SLOT } from '../../src/engine/session/oneIsland'
import type { PluginApi } from '../../src/sdk'

const plugins = Object.values(import.meta.glob<{ default: GamePlugin }>('../../src/plugins/*/index.{ts,tsx}', { eager: true })).map((m) => m.default)
const contentFiles = import.meta.glob<string>('../../content/**/*.json5', { eager: true, query: '?raw', import: 'default' })
const configFiles = import.meta.glob<string>('../../config/*.json5', { eager: true, query: '?raw', import: 'default' })

let failStart = false
/** A plugin with a save of its own, whose start can be made to throw. */
const bees = (): GamePlugin => ({
  id: 'bees',
  setup(api: PluginApi) {
    let honey = 0
    api.save.register<{ honey: number }>({ version: 1, save: () => ({ honey }), load: (d) => void (honey = d.honey) })
  },
  start() {
    if (failStart) throw new Error('start broke')
  },
})
const island = (name = 'Home') => headless({ plugins: [...plugins, bees()], contentFiles, configFiles, island: { seed: 4242, name } })
const stored = async (g: HeadlessGame) => (await g.sessions.storage.read(ISLAND_SLOT))!
const edit = async (g: HeadlessGame, change: (d: SaveData) => void) => {
  const d = await stored(g)
  change(d)
  await g.sessions.storage.write(d)
}

beforeEach(() => {
  failStart = false
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  vi.spyOn(console, 'log').mockImplementation(() => undefined)
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 5, 1, 12))
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

it('playing the copy made before loading keeps the island that was played till then', async () => {
  const g = await island()
  await g.sessions.save()
  await edit(g, (d) => (d.plugins.bees = { version: 9, data: 'future' }))
  await g.sessions.load()
  expect((await g.sessions.extras()).map((m) => m.slot)).toEqual([BACKUP_SLOT])
  g.sessions.session.playTime = 36000
  // the menu's «Играть им» on the copy
  await g.sessions.swapIn(BACKUP_SLOT)
  await g.sessions.load()
  expect((await g.sessions.extras()).map((m) => [m.name, m.playTime])).toContainEqual(['Home', 36000])
  expect((await stored(g)).meta).toMatchObject({ name: 'Home', playTime: 0 })
}, 60_000)

it('the copy is the island as it was read, not as the days since have changed it', async () => {
  const g = await island()
  await g.sessions.save()
  await edit(g, (d) => {
    d.plugins.bees = { version: 9, data: 'future' }
    const { residents } = d.plugins.villagers!.data as { residents: Record<string, { leaving: number }> }
    Object.values(residents)[0]!.leaving = g.time.now().dayIndex + 1
  })
  const file = await stored(g)
  vi.setSystemTime(new Date(2026, 5, 4, 12))
  await g.sessions.load()
  const copy = (await g.sessions.storage.read(BACKUP_SLOT))!
  expect(copy.plugins).toEqual(file.plugins)
  expect(copy.entities).toEqual(file.entities)
}, 60_000)

it('a plugin that does not start keeps its data in the save, and the player is told', async () => {
  const g = await island()
  await g.sessions.save()
  await edit(g, (d) => (d.plugins.bees = { version: 1, data: { honey: 77 } }))
  failStart = true
  await g.sessions.load()
  expect(g.plugins.states.get('bees')?.state).toBe('failed')
  expect(g.ui.notices.value.some((n) => n.text.includes('bees'))).toBe(true)
  expect((await g.sessions.extras()).map((m) => m.slot)).toEqual([BACKUP_SLOT])
  await g.sessions.save()
  expect((await stored(g)).plugins.bees).toEqual({ version: 1, data: { honey: 77 } })
}, 60_000)
