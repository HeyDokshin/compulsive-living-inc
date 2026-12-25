/** The whole game with nothing to show it: every plugin on a real island, under Node. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { GamePlugin } from '../../src/engine/Game'
import { headless, type HeadlessGame } from '../../src/engine/headless/HeadlessGame'

const plugins = Object.values(import.meta.glob<{ default: GamePlugin }>('../../src/plugins/*/index.{ts,tsx}', { eager: true })).map((m) => m.default)
const contentFiles = import.meta.glob<string>('../../content/**/*.json5', { eager: true, query: '?raw', import: 'default' })
const configFiles = import.meta.glob<string>('../../config/*.json5', { eager: true, query: '?raw', import: 'default' })

const island = (seed?: number) => headless({ plugins, contentFiles, configFiles, island: { seed } })
const stopped = (game: HeadlessGame) =>
  game.scheduler
    .list()
    .filter((s) => !s.enabled)
    .map((s) => s.id)
const notLoaded = (game: HeadlessGame) => [...game.plugins.states].filter(([, s]) => s.state !== 'loaded').map(([id, s]) => `${id}: ${s.reason ?? s.state}`)
/** The island's blocks, as one number. */
function ground(game: HeadlessGame): number {
  let sum = 0
  const w = game.world
  for (let x = 0; x < w.island.sizeX; x += 3) for (let z = 0; z < w.island.sizeZ; z += 3) sum = (sum * 31 + w.surfaceY(x, z)) | 0
  return sum
}

let errors: ReturnType<typeof vi.spyOn>
beforeEach(() => {
  errors = vi.spyOn(console, 'error').mockImplementation(() => undefined)
  // the island's calendar is the real one: the tests live on one fixed day, whenever they are run
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 5, 1, 12))
})
afterEach(() => {
  errors.mockRestore()
  vi.useRealTimers()
})

it('every plugin starts on a new island, with someone to play who stands on the ground', async () => {
  const game = await island()
  expect(notLoaded(game)).toEqual([])
  expect(plugins.length).toBeGreaterThan(60)
  const players = game.entities.world.entities.filter((e) => e.player)
  expect(players).toHaveLength(1)
  const at = players[0]!.transform!
  expect(at.y).toBeGreaterThan(0)
  expect(game.world.isSolid(Math.floor(at.x), Math.floor(at.y) - 1, Math.floor(at.z))).toBe(true)
  expect(errors).not.toHaveBeenCalled()
}, 60_000)

it('the first moments of a new island go by with every system at work and nothing gone wrong', async () => {
  const game = await island()
  game.tick(200)
  expect(stopped(game)).toEqual([])
  expect(errors).not.toHaveBeenCalled()
}, 60_000)

it('a month goes by, a day at a time: every day is told, and no system gives up', async () => {
  const game = await island()
  const days: number[] = []
  game.events.on('time:day', ({ dayIndex }) => void days.push(dayIndex))
  const first = game.time.now().dayIndex
  game.days(30, 20)
  expect(days).toEqual(Array.from({ length: 30 }, (_, i) => first + 1 + i))
  expect(stopped(game)).toEqual([])
  expect(errors).not.toHaveBeenCalled()
}, 60_000)

it('the island is saved and read back as it was', async () => {
  const game = await island(4242)
  game.days(3, 20)
  game.tick(100)
  const before = { day: game.time.now().dayIndex, ground: ground(game), kinds: kinds(game) }
  expect(await game.sessions.save()).not.toBeNull()
  game.days(2, 20) // what came after the save is not in it
  await game.sessions.load()
  game.tick(100) // (what a festival puts up is put up anew from the calendar)
  expect(notLoaded(game)).toEqual([])
  expect(game.sessions.session.loaded).toBe(true)
  expect({ day: game.time.now().dayIndex, ground: ground(game), kinds: kinds(game) }).toEqual(before)
  expect(errors).not.toHaveBeenCalled()
}, 60_000)

it('every tag a plugin reacts to an action by is carried by some action of the game', async () => {
  const game = await island(11)
  const acts = game.registries.get('interactions')
  // (snow under a shovel, bugs fleeing a net, grass gone with a weed, the shovel's preview, the first hole, the day's tasks)
  const read = [
    'core:digs',
    'core:net_swings',
    'core:weeding',
    'core:hole_fills',
    'core:lifts',
    'core:holes',
    'core:flower_watering',
    'core:tree_shakes',
    'core:placing',
    'core:paving',
  ]
  expect(read.filter((tag) => acts.tagged(`#${tag}`).length === 0)).toEqual([])
}, 60_000)

it('the same seed makes the same island, another seed another', async () => {
  const [a, b, c] = await Promise.all([island(7), island(7), island(8)])
  expect(ground(a!)).toBe(ground(b!))
  expect(ground(c!)).not.toBe(ground(a!))
}, 60_000)

it('the same island lived the same way goes the same way: who is where, and what lies about', async () => {
  const live = async (seed: number) => {
    const game = await island(seed)
    game.days(10, 40)
    return game.entities.world.entities
      .map(
        (e) =>
          `${Object.keys(e)
            .filter((k) => k !== 'view')
            .sort()
            .join('+')}@${at(e.transform)}`,
      )
      .sort()
  }
  const [a, b, c] = [await live(11), await live(11), await live(12)]
  expect(a.length).toBeGreaterThan(100)
  expect(b).toEqual(a)
  expect(c).not.toEqual(a)
}, 60_000)

const at = (t?: { x: number; y: number; z: number; rotY?: number }) => (t ? [t.x, t.y, t.z, t.rotY ?? 0].map((n) => n.toFixed(3)).join(',') : '-')

/** How many entities there are with each part (what they are made of), their look aside: it is not saved. */
function kinds(game: HeadlessGame): Record<string, number> {
  const out: Record<string, number> = {}
  for (const e of game.entities.world.entities) {
    for (const k of Object.keys(e)) if (k !== 'view') out[k] = (out[k] ?? 0) + 1
  }
  return out
}
