/** A scene is still playing when the island is saved, or left for another one: what it was about is neither lost nor carried over. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { GamePlugin } from '../../src/engine/Game'
import { headless, type HeadlessGame } from '../../src/engine/headless/HeadlessGame'
import { orQuiet } from '../../src/engine/headless/quiet'
import type { InteractionContext } from '../../src/engine/interact/Interactions'
import type { Entity, Services } from '../../src/sdk'

const plugins = Object.values(import.meta.glob<{ default: GamePlugin }>('../../src/plugins/*/index.{ts,tsx}', { eager: true })).map((m) => m.default)
const contentFiles = import.meta.glob<string>('../../content/**/*.json5', { eager: true, query: '?raw', import: 'default' })
const configFiles = import.meta.glob<string>('../../config/*.json5', { eager: true, query: '?raw', import: 'default' })
const island = () => headless({ plugins, contentFiles, configFiles, island: { seed: 4242 } })

const service = <K extends keyof Services>(g: HeadlessGame, name: K) => g.services.get(name as string) as Services[K]
const scene = (g: HeadlessGame) => service(g, 'scenes:play').current.value
const player = (g: HeadlessGame): Entity => g.entities.world.entities.find((e) => e.player)!
const command = (g: HeadlessGame, name: string, ...args: string[]) =>
  g.commands
    .all()
    .find((c) => c.name === name)!
    .run(args, g as never)
const rest = (ms = 20) => new Promise((r) => setTimeout(r, ms))

beforeEach(() => {
  // a page whose timers and frames do come (the quiet one never answers them): entering a place waits for both
  vi.stubGlobal('window', orQuiet({ setTimeout: (f: () => void, ms: number) => setTimeout(f, ms) }))
  vi.stubGlobal('requestAnimationFrame', (f: (t: number) => void) => setTimeout(() => f(performance.now()), 1))
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 5, 1, 12))
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('the workbench lesson running when a new island is begun is not taken for given there', async () => {
  const g = await island()
  command(g, 'recipes', 'lesson')
  await rest()
  expect(scene(g)).toBe('crafting:lesson')
  await g.sessions.newGame({ seed: 8, intro: false })
  await rest()
  expect(g.time.claimed('crafting:lesson')).toBe(false)
  g.events.emit('onboarding:stage', { stage: 'done' }) // the introduction there is over
  for (let n = 0; n < 60 && !scene(g); n++) {
    g.tick(3)
    await rest(100)
  }
  expect(scene(g)).toBe('crafting:lesson')
}, 60_000)

it('whoever waits for the end of a scene does not go on on another island', async () => {
  const g = await island()
  const went = vi.fn()
  const left = service(g, 'scenes:play')
  void left.play('crafting:lesson').then(went)
  await rest()
  expect(scene(g)).toBe('crafting:lesson')
  await g.sessions.newGame({ seed: 8, intro: false })
  await rest()
  expect(left.current.value).toBeNull() // it is over…
  expect(went).not.toHaveBeenCalled() // …and nobody acts on it
  // skipped by the player it ends as ever
  void service(g, 'scenes:play').play('crafting:lesson').then(went)
  await rest()
  service(g, 'scenes:play').skip()
  await rest()
  expect(went).toHaveBeenCalledWith({ skipped: true, how: 'skipped' })
}, 60_000)

/** Skip scenes until none plays. */
async function finishScenes(g: HeadlessGame): Promise<void> {
  for (let i = 0; i < 200 && scene(g); i++) {
    service(g, 'scenes:play').skip()
    g.tick(5)
    await rest(2)
  }
}
/** The islet's goal: the cell it is on, used. */
function useGoal(g: HeadlessGame): void {
  const def = g.interactionDefs.get('expeditions:goal')!
  const n = g.world.voxels
  const { x: ox, z: oz } = g.interiors.origin(g.interiors.current!)
  for (let x = ox; x < ox + n.sizeX; x++)
    for (let z = oz; z < oz + n.sizeZ; z++) {
      const ctx = { actor: player(g), x, y: 0, z, entities: [] } as unknown as InteractionContext
      if (def.when!(ctx)) return void def.run(ctx)
    }
  throw new Error('no goal here')
}

it('an islet’s reward is paid with its goal: closing the game during the story does not lose it, and it comes once', async () => {
  vi.stubGlobal('requestAnimationFrame', (f: (t: number) => void) => setTimeout(() => f(performance.now()), 1))
  const g = await island()
  await g.transit.change(player(g), 'expeditions:caves')
  await rest()
  await finishScenes(g)
  command(g, 'expedition', 'solve')
  const bells = () => service(g, 'economy:wallet').bells.value
  const before = bells()
  useGoal(g)
  await rest()
  expect(scene(g)).toBe('expeditions:story_caves')
  await g.sessions.save()
  await g.sessions.load()
  await rest()
  expect(service(g, 'expeditions:progress').finished()).toContain('expeditions:caves')
  expect(bells() - before).toBe(3000)
  // the story again, to its end: nothing more for it
  useGoal(g)
  await rest()
  await finishScenes(g)
  await rest()
  expect(bells() - before).toBe(3000)
  vi.unstubAllGlobals()
}, 60_000)
