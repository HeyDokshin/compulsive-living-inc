/**
 * Several community projects finished at once, on a real island: Kapa comes once and tells it all in one speech, with
 * the morning and the lighthouse in it; nothing earned depends on hearing her out.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { GamePlugin } from '../../src/engine/Game'
import { headless, type HeadlessGame } from '../../src/engine/headless/HeadlessGame'
import { orQuiet } from '../../src/engine/headless/quiet'
import type { Services } from '../../src/sdk'

const plugins = Object.values(import.meta.glob<{ default: GamePlugin }>('../../src/plugins/*/index.{ts,tsx}', { eager: true })).map((m) => m.default)
const contentFiles = import.meta.glob<string>('../../content/**/*.json5', { eager: true, query: '?raw', import: 'default' })
const configFiles = import.meta.glob<string>('../../config/*.json5', { eager: true, query: '?raw', import: 'default' })

beforeEach(() => {
  vi.stubGlobal('window', orQuiet({ setTimeout: (f: () => void, ms: number) => setTimeout(f, ms) }))
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 5, 1, 12))
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const PROJECTS = ['shore_trail', 'greenhouse', 'stars', 'pier']

async function island() {
  const g = await headless({ plugins, contentFiles, configFiles, island: { seed: 7 } })
  // (the workbench lesson is another story)
  g.time.claim('crafting:lesson')
  const scenes = g.services.get<Services['scenes:play']>('scenes:play')
  const log: string[] = []
  const events = g.events as unknown as { on(name: string, fn: (e: { id: string; skipped?: boolean; scripts?: string[] }) => void): void }
  events.on('scenes:started', ({ id, scripts }) => void log.push(`start ${id}${scripts ? ` ${scripts.join(' ')}` : ''}`))
  events.on('scenes:ended', ({ id, skipped }) => void log.push(`end ${id}${skipped ? ' skipped' : ''}`))
  let arrived = 0
  g.entities.world.onEntityAdded.subscribe((e) => void (e.visitor && arrived++))
  const cut = g.services.get<Services['cutscene:talk']>('cutscene:talk')
  const shown = vi.spyOn(cut, 'show')
  const frame = g.scheduler.list().find((s) => s.id === 'scenes:scene')!
  /** A little time goes by; `on`: and the player presses on to the next line. */
  const step = async (on: boolean) => {
    g.tick(5)
    frame.run({ dt: 0.25, time: 0 } as never)
    if (on) {
      g.input.hold('player:use', true)
      g.input.hold('player:use', false)
    }
    await new Promise((done) => setTimeout(done, 0))
  }
  const fill = (id: string, stages = 4) => {
    for (let n = 0; n < stages; n++) g.commands.require('projects:projects').run(['fill', id], {} as never)
  }
  const until = async (done: () => boolean, on = true) => {
    for (let i = 0; i < 400 && !done(); i++) await step(on)
    expect(done()).toBe(true)
  }
  return { g, scenes, log, step, fill, until, shown, arrived: () => arrived }
}
const progress = (g: HeadlessGame) =>
  g.services
    .get<Services['projects:progress']>('projects:progress')
    .all()
    .map((p) => p.done)

it.each([2, 3, 4])(
  '%i projects finished at once: one scene, one arrival, every reward',
  async (n) => {
    const s = await island()
    for (const id of PROJECTS.slice(0, n)) s.fill(id)
    await s.until(() => s.scenes.current.value !== null, false)
    expect(s.scenes.current.value).toBe('scenes:told')
    await s.until(() => s.scenes.current.value === null)
    for (let i = 0; i < 30; i++) await s.step(false)
    expect(s.log).toHaveLength(2)
    expect(s.log[0]!.split(' ')).toHaveLength(2 + n)
    expect(s.log[1]).toBe('end scenes:told')
    expect(s.arrived()).toBe(1)
    // to each of them in turn, and back once
    expect(s.shown.mock.calls.map(([place]) => !!place)).toEqual([...Array.from({ length: n }, () => true), false])
    expect(progress(s.g).filter(Boolean)).toHaveLength(n)
    for (const id of PROJECTS.slice(0, n)) expect(s.g.time.claimed(`projects:reward:projects:${id}`)).toBe(true)
    expect(s.g.ui.holds.list()).toEqual([])
  },
  60_000,
)

it('one finished stage plays its own scene, as ever', async () => {
  const s = await island()
  s.fill('greenhouse', 1)
  await s.until(() => s.scenes.current.value !== null, false)
  await s.until(() => s.scenes.current.value === null)
  expect(s.log).toEqual(['start projects:greenhouse_markers', 'end projects:greenhouse_markers'])
}, 60_000)

it('a story of Kapa’s and the morning the same day are part of the speech; Mira comes with hers after it', async () => {
  const s = await island()
  s.fill('stars')
  s.fill('pier')
  void s.scenes.tell({ topic: 'morning', teller: 'kapa', script: 'daily:morning', vars: () => ({ intro: 'Hi', bye: 'Bye' }) })
  void s.scenes.tell({ topic: 'story', teller: 'kapa', script: 'lighthouse:c1_end' })
  const mira = s.scenes.tell({ topic: 'story', order: 1, teller: 'mira', script: 'lighthouse:c2_end' })
  await s.until(() => s.log.length === 4)
  expect(await mira).toEqual({ skipped: false, how: 'played' })
  expect(s.log).toEqual([
    'start scenes:told lighthouse:c1_end projects:stars_open projects:pier_open daily:morning',
    'end scenes:told',
    'start lighthouse:c2_end',
    'end lighthouse:c2_end',
  ])
}, 60_000)

it('skipped in the middle, or left with the game: the projects stand, the rewards are given, and it is not told twice', async () => {
  const s = await island()
  for (const id of PROJECTS) s.fill(id)
  await s.until(() => s.scenes.current.value !== null, false)
  await s.step(true)
  await s.step(true)
  // saved while she speaks: everything is in it
  const saved = JSON.stringify(s.g.sessions.saves.snapshot())
  for (const id of PROJECTS) expect(saved).toContain(`projects:reward:projects:${id}`)
  expect(progress(s.g)).toEqual([true, true, true, true])
  s.scenes.skip()
  await s.until(() => s.scenes.current.value === null, false)
  for (let i = 0; i < 30; i++) await s.step(false)
  expect(s.log.slice(1)).toEqual(['end scenes:told skipped'])
  expect(s.g.ui.holds.list()).toEqual([])
}, 60_000)
