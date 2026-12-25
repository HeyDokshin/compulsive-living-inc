/** The crafting lesson gives the player the controls for a task; a story begun then takes its place and leaves nothing held. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { GamePlugin } from '../../src/engine/Game'
import { headless } from '../../src/engine/headless/HeadlessGame'
import type { Entity } from '../../src/engine/types'

const plugins = Object.values(import.meta.glob<{ default: GamePlugin }>('../../src/plugins/*/index.{ts,tsx}', { eager: true })).map((m) => m.default)
const contentFiles = import.meta.glob<string>('../../content/**/*.json5', { eager: true, query: '?raw', import: 'default' })
const configFiles = import.meta.glob<string>('../../config/*.json5', { eager: true, query: '?raw', import: 'default' })

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 5, 1, 12))
})
afterEach(() => void vi.useRealTimers())

it('a story picked during the last task of the crafting lesson: the lesson is over, the story plays, the player is free after it', async () => {
  const game = await headless({ plugins, contentFiles, configFiles, island: { seed: 4242 } })
  const scenes = game.services.get<{ current: { value: string | null }; skip(): void }>('scenes:play')
  const events = game.events as unknown as {
    on(name: string, fn: (e: { id: string; skipped?: boolean; task?: string }) => void): void
    emit(name: string, e: object): void
  }
  const log: string[] = []
  const tasks: string[] = []
  events.on('scenes:taskDone', ({ task }) => void tasks.push(task!))
  events.on('scenes:started', ({ id }) => void log.push(`start ${id}`))
  events.on('scenes:ended', ({ id, skipped }) => void log.push(`end ${id} ${skipped ? 'skipped' : 'played'}`))
  const system = game.scheduler.list().find((s) => s.id === 'scenes:scene')!
  /** A little time of the scene, and the use key: the next line. */
  const step = async () => {
    system.run({ dt: 0.3, time: 0 } as never)
    game.tick(3)
    game.input.hold('player:use', true)
    game.input.hold('player:use', false)
    await new Promise((done) => setTimeout(done, 0))
  }

  game.commands
    .all()
    .find((c) => c.name === 'recipes')!
    .run(['lesson'], {} as never)
  const locked = () => game.ui.holds.locked.value
  const all = game.entities.world.entities as Array<Entity & { decor?: { piece: string } }>
  for (let i = 0; i < 200 && !(tasks.length === 2 && !locked()); i++) {
    if (!locked() && scenes.current.value) {
      const me = all.find((e) => e.player)!
      const bench = all.find((e) => e.decor?.piece.includes('workbench'))!
      Object.assign(me.transform!, { x: bench.transform!.x + 1, z: bench.transform!.z })
      if (tasks.length === 1) game.services.get<{ learn(id: string): void }>('crafting:book').learn('crafting:bonfire')
    }
    await step()
  }
  // the bonfire is to be made, and the player may go where they like
  expect(tasks).toHaveLength(2)
  expect(scenes.current.value).toBe('crafting:lesson')
  expect(locked()).toBe(false)

  const choices = game.hooks.run('villagers:choices' as never, [] as never, { id: 'villagers:ponchik' } as never) as unknown as Array<[string, () => void]>
  choices.find(([label]) => label.startsWith('📖'))![1]()
  for (let i = 0; i < 10; i++) await step()
  // the lesson is over, the story goes on by itself up to its question
  expect(log).toEqual(['start crafting:lesson', 'end crafting:lesson skipped', 'start stories:ponchik_1_open'])
  expect(scenes.current.value).toBe('stories:ponchik_1_open')
  scenes.skip()
  await step()
  expect(scenes.current.value).toBeNull()
  expect(game.ui.holds.list().map((h) => h.reason)).toEqual([])
}, 60_000)
