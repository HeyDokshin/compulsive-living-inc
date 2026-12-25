/** The real game's saves, all plugins loaded: what the player does with islands never loses one. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { GamePlugin } from '../../src/engine/Game'
import { headless, type HeadlessGame } from '../../src/engine/headless/HeadlessGame'
import { orQuiet } from '../../src/engine/headless/quiet'
import type { SaveData } from '../../src/engine/save/format'
import { BACKUP_SLOT, ISLAND_SLOT } from '../../src/engine/session/oneIsland'
import type { PluginApi, Services } from '../../src/sdk'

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

/** Long enough for a save that was only started (an autosave) to be asked for and written. */
const settled = () => new Promise((r) => setTimeout(r, 30))
/** Out of the title screen, which a game without a page has not got. */
const inPlay = (g: HeadlessGame) => Object.assign(g, { title: { visible: { value: false } } })
const hours = (h: number) => vi.setSystemTime(new Date(2026, 5, 1, 12 + h))

it('a window left open does not write its old island over the one played since in another', async () => {
  const a = await island()
  inPlay(a)
  await a.sessions.save() // hidden, as the other window opens
  const b = await island('other')
  b.sessions.storage = a.sessions.storage
  await b.sessions.load()
  hours(2)
  b.sessions.session.playTime += 7200
  await b.sessions.save()
  // back in the old window: its autosave, a quest's own save, the button in the menu
  a.sessions.tick(a.engineConfig.save.autosaveMinutes * 60 + 1, true)
  await settled()
  expect((await stored(a)).meta.playTime).toBe(7200)
  expect(await a.sessions.save()).toBeNull()
  expect((await stored(a)).meta.playTime).toBe(7200)
  // it says so, over everything
  expect(a.ui.cover.value).not.toBeNull()
  // …and what was played there can still be had as a file
  a.sessions.session.playTime = 55
  const file = JSON.parse(a.sessions.exportPlayed()) as SaveData
  expect(file.meta).toMatchObject({ name: 'Home', playTime: 55 })
  expect(file.plugins.villagers).toBeTruthy()
  // the newer island loaded, this window is the one that saves, and the other the one that is told
  await a.sessions.load()
  expect(a.ui.cover.value).toBeNull()
  expect(a.sessions.session.playTime).toBe(7200)
  hours(3)
  a.sessions.session.playTime += 60
  expect(await a.sessions.save()).toMatchObject({ playTime: 7260 })
  inPlay(b)
  expect(await b.sessions.save()).toBeNull()
  expect(b.ui.cover.value).not.toBeNull()
}, 60_000)

it('an island started, swapped in or taken from a file is saved over the old one, and other windows keep their hands off it', async () => {
  const a = await island()
  await a.sessions.save()
  const old = await a.sessions.exportSlot()
  const b = await island('other')
  inPlay(b)
  b.sessions.storage = a.sessions.storage
  await b.sessions.load()

  hours(1)
  await a.sessions.newGame({ name: 'New', seed: 5 })
  expect((await stored(a)).meta.name).toBe('New')
  expect(await b.sessions.save()).toBeNull()
  expect((await stored(a)).meta.name).toBe('New')

  await a.sessions.replaceFromFile(old)
  await a.sessions.load()
  expect(a.sessions.session.name).toBe('Home')
  hours(2)
  expect(await a.sessions.save()).toMatchObject({ name: 'Home' })

  await a.sessions.storage.write({ ...(await stored(a)), meta: { ...(await stored(a)).meta, slot: 'slot2', name: 'Older' } })
  hours(3)
  a.sessions.session.playTime = 500
  await a.sessions.swapIn('slot2')
  expect((await a.sessions.extras()).map((m) => [m.name, m.playTime])).toEqual([['Home', 500]])
  await a.sessions.load()
  hours(4)
  expect(await a.sessions.save()).toMatchObject({ name: 'Older' })
}, 60_000)

it('an old island is deleted only while it is the one on the list', async () => {
  const g = await island()
  await g.sessions.save()
  const home = await stored(g)
  await g.sessions.storage.write({ ...home, meta: { ...home.meta, slot: 'slot2', name: 'Older', playTime: 9 } })
  const [listed] = await g.sessions.extras()
  // another window has swapped it in: the island played till now stands there
  await g.sessions.storage.write({ ...home, meta: { ...home.meta, slot: 'slot2' } })
  await expect(g.sessions.removeExtra(listed!)).rejects.toThrow()
  const [now] = await g.sessions.extras()
  expect(now!.name).toBe('Home')
  await g.sessions.removeExtra(now!)
  expect(await g.sessions.extras()).toEqual([])
}, 60_000)

it('the page: a save as it closes is written at once, but not before a look when there is reason for one', async () => {
  const a = await island()
  inPlay(a)
  const on: Record<string, () => void> = {}
  const page = { visibilityState: 'visible', addEventListener: (type: string, fn: () => void) => void (on[type] = fn) }
  vi.stubGlobal('document', page)
  vi.stubGlobal('window', { addEventListener: page.addEventListener })
  const turn = (to: string) => {
    page.visibilityState = to
    on.visibilitychange!()
  }
  a.sessions.installSaveOnHide()
  await a.sessions.save()
  const { storage } = a.sessions
  const write = vi.spyOn(storage, 'write')
  a.sessions.session.playTime = 100
  turn('hidden')
  expect(write).toHaveBeenCalledTimes(1) // already, before anything was waited for
  await settled()
  // hidden, it was played on elsewhere; shown for a moment and closed
  hours(2)
  const played = await stored(a)
  await storage.write({ ...played, meta: { ...played.meta, savedAt: Date.now(), playTime: 7200 } })
  write.mockClear()
  turn('visible')
  turn('hidden')
  await settled()
  expect(write).not.toHaveBeenCalled()
  expect((await stored(a)).meta.playTime).toBe(7200)
  expect(a.ui.cover.value).not.toBeNull()
  vi.unstubAllGlobals()
}, 60_000)

it('the page is closed while an island is taken from a file: the one in play does not go over it', async () => {
  const a = await island()
  inPlay(a)
  await a.sessions.save()
  const file = JSON.parse(await a.sessions.exportSlot()) as SaveData
  file.meta.name = 'From the file'
  hours(1)
  await a.sessions.save()
  const taking = a.sessions.replaceFromFile(JSON.stringify(file))
  expect(await a.sessions.save(true)).toBeNull()
  await taking
  expect((await stored(a)).meta.name).toBe('From the file')
}, 60_000)

it('an island this window puts there itself is not taken for another window’s — unless its loading never comes', async () => {
  const a = await island()
  inPlay(a)
  await a.sessions.save()
  const file = await a.sessions.exportSlot()
  hours(1)
  await a.sessions.save()
  await a.sessions.replaceFromFile(file)
  // (the page has the focus back from the file dialog, and looks; a quest saves)
  expect(await a.sessions.current()).toBe(false)
  expect(await a.sessions.save()).toBeNull()
  expect(a.ui.cover.value).toBeNull()
  a.sessions.tick(a.engineConfig.save.watchSeconds, true)
  await settled()
  expect(a.ui.cover.value).not.toBeNull()
  await a.sessions.load()
  expect(a.ui.cover.value).toBeNull()
  hours(2)
  expect(await a.sessions.save()).not.toBeNull()
}, 60_000)

/** How many things of each kind stand on the island: by the parts that make them what they are. */
const COMMON = new Set(['uid', 'prefab', 'name', 'transform', 'model', 'silhouette', 'blobShadow', 'blocker'])
function census(g: HeadlessGame): Record<string, number> {
  const out: Record<string, number> = {}
  for (const e of g.entities.world.entities)
    for (const [part, value] of Object.entries(e)) if (value !== undefined && !COMMON.has(part)) out[part] = (out[part] ?? 0) + 1
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)))
}

it('while data of plugins cannot be read, the island is not furnished anew at every load', async () => {
  const g = await island()
  const who = () => g.entities.world.entities.flatMap((e) => (e.villager ? [e.villager.id] : [])).sort()
  // one more than an island begins with
  const bond = () => g.services.get('villagers:bond') as Services['villagers:bond']
  expect(
    g.registries
      .get<{ id: string }>('villagers:villagers')
      .ids()
      .some((id) => !who().includes(id) && bond().invite(id)),
  ).toBe(true)
  const neighbours = who()
  await g.sessions.save()
  const good = (await stored(g)).plugins
  const first = census(g)
  await edit(g, (d) => {
    for (const [key, saved] of Object.entries(d.plugins)) if (!key.startsWith('engine:')) saved.version = 99
  })
  for (let i = 0; i < 3; i++) {
    await g.sessions.load()
    expect(census(g)).toEqual(first)
    expect(who()).toEqual(neighbours)
    expect([...bond().ids()].sort()).toEqual(neighbours) // each of them can be talked to
    await g.sessions.save()
  }
  // …and once it can be read again, nothing is there twice
  await edit(g, (d) => (d.plugins = good))
  await g.sessions.load()
  expect(census(g)).toEqual(first)
}, 60_000)

it('the zoom kept while in a room is of that island: another one neither begins with the room’s nor gets it later', async () => {
  vi.stubGlobal('requestAnimationFrame', (f: (t: number) => void) => setTimeout(() => f(performance.now()), 1))
  const g = await island()
  // the picture is ready at once: only the zoom is looked at here
  Object.assign(g, { renderer: orQuiet({ chunks: orQuiet({ terrainReady: true, meshedCount: 1, pending: 0, retryFailed() {}, recoverStalled() {} }) }) })
  g.ui.veil = () => Promise.resolve()
  const player = () => g.entities.world.entities.find((e) => e.player)!
  const { camera, interior } = g.engineConfig
  const room = [...g.transit.rooms.keys()][0]!
  camera.zoom = interior.minZoom / 2
  await g.transit.change(player(), room)
  expect(camera.zoom).toBe(interior.minZoom)

  // the same island loaded where it was left: in the room, and out of it as before
  await g.sessions.save()
  await g.sessions.load()
  expect(g.interiors.current).toBe(room)
  expect(camera.zoom).toBe(interior.minZoom)
  await g.transit.change(player(), null)
  expect(camera.zoom).toBe(interior.minZoom / 2)

  await g.transit.change(player(), room)
  await g.sessions.newGame({ name: 'second' })
  expect(g.interiors.current).toBeNull()
  expect(camera.zoom).toBe(interior.minZoom / 2)
  camera.zoom = interior.minZoom * 2
  await g.transit.change(player(), room)
  await g.transit.change(player(), null)
  expect(camera.zoom).toBe(interior.minZoom * 2)
  vi.unstubAllGlobals()
}, 60_000)
