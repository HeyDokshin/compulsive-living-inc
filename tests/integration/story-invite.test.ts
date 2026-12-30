/** The neighbour a finished story invites comes also when the game is closed during its closing talk. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { orQuiet } from '../../src/engine/headless/quiet'
import type { HeadlessGame } from '../../src/engine/headless/HeadlessGame'
import { clock, headlessIsland, service } from '../helpers/headlessIsland'

const rest = (ms = 5) => new Promise((r) => setTimeout(r, ms))
const scene = (g: HeadlessGame) => service(g, 'scenes:play').current.value
beforeEach(() => {
  vi.stubGlobal('window', orQuiet({ setTimeout: (f: () => void, ms: number) => setTimeout(f, ms) }))
  vi.stubGlobal('requestAnimationFrame', (f: (t: number) => void) => setTimeout(() => f(performance.now()), 1))
  clock(2026, 5, 1)
})
afterEach(() => void vi.useRealTimers())

const skipAll = async (g: HeadlessGame) => {
  for (let i = 0; i < 200 && scene(g); i++) {
    service(g, 'scenes:play').skip()
    g.tick(3)
    await rest(2)
  }
  await rest(20)
}
/** Tell the story of somebody who lives here to its last closing talk; how many lived here before it. */
const toTheEnd = async (g: HeadlessGame) => {
  const bond = service(g, 'villagers:bond')
  const arc = (g.registries.get('stories:arcs').all() as unknown as Array<{ id: string; villager: string }>).find((a) => bond.get(a.villager))!
  const next = () =>
    g.commands
      .all()
      .find((c) => c.name === 'stories')!
      .run(['next', arc.id], g as never)
  const ended = vi.fn()
  g.events.on('stories:finished', ended)
  const before = [...bond.ids()].length
  for (let i = 0; i < 9 && !ended.mock.calls.length; i++) {
    await skipAll(g)
    next()
    await rest(20)
  }
  expect(ended).toHaveBeenCalled()
  expect(scene(g)).toContain('close')
  return before
}

it.each([false, true])(
  'the story over, the next neighbour is invited (closed during the talk: %s)',
  async (closed) => {
    const g = await headlessIsland(5)
    const before = await toTheEnd(g)
    if (closed) {
      await g.sessions.save()
      await g.sessions.load()
      await rest(20)
    }
    await skipAll(g)
    expect([...service(g, 'villagers:bond').ids()].length).toBe(before + 1)
  },
  60_000,
)
