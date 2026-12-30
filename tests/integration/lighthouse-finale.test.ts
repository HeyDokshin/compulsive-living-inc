/** The finale's chapters are played: their quests come after the lighthouse story, one chapter after another. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import JSON5 from 'json5'
import type { HeadlessGame } from '../../src/engine/headless/HeadlessGame'
import type { Saved } from '../../src/plugins/lighthouse'
import { clock, headlessIsland, reload, reloadWith, savedOf } from '../helpers/headlessIsland'
import quests from '../../content/lighthouse/lighthouse.quests.json5?raw'

beforeEach(() => clock(2026, 5, 1))
afterEach(() => void vi.useRealTimers())

const TOLD = (JSON5.parse(quests) as { entries: Array<{ id: string; chapter: string }> }).entries
  .filter((q) => q.chapter.startsWith('lighthouse:c'))
  .map((q) => q.id)
const saved = (g: HeadlessGame) => savedOf<Saved>(g, 'lighthouse')
const command = (g: HeadlessGame, name: string, ...args: string[]) =>
  g.commands
    .all()
    .find((c) => c.name === name)!
    .run(args, g as never)
const look = (g: HeadlessGame) => g.scheduler.run('frame', { dt: 1, alpha: 1 } as never)

/** Two chapters of a finale of our own: whatever the game's tell, these are short. */
function chaptersOf(g: HeadlessGame) {
  const defs = g.registries.get('lighthouse:finale' as never) as unknown as {
    get(id: string): { id: string; order: number }
    register(e: object, by: string): void
  }
  const quest = g.registries.get('lighthouse:quests' as never) as unknown as {
    all(): Array<{ id: string; chapter: string }>
    register(e: object, by: string): void
  }
  for (const n of [1, 2]) {
    defs.register(
      { id: `t:f${n}`, order: 100 + n, title: `lh.f${n}`, need: 0, steps: [], start: `t:f${n}_start`, end: `t:f${n}_end`, reward: { bells: 100 * n } },
      'test',
    )
    for (const k of [1, 2]) quest.register({ id: `t:f${n}q${k}`, chapter: `t:f${n}`, order: k, title: 'lh.q.craft', track: 'craft', count: 1 }, 'test')
  }
}
/** An island where the lighthouse story is told, and these chapters of the finale are open. */
async function told(finale: string[]) {
  const g = await headlessIsland()
  chaptersOf(g)
  await reloadWith(g, 'lighthouse', { ...saved(g), story: { ...saved(g).story, started: true, done: TOLD, scenes: [] }, finale, begun: [] })
  return g
}
const mine = (g: HeadlessGame) => saved(g).story.scenes.filter((s) => s.startsWith('t:'))
const done = (g: HeadlessGame) => saved(g).story.done.filter((q) => q.startsWith('t:'))

describe('a chapter of the finale', () => {
  it('that was open before it had anything to play begins, once', async () => {
    const g = await told(['t:f1'])
    look(g)
    expect(mine(g)).toEqual(['t:f1_start'])
    // (a scene without a script is let go once it was its turn: it is not asked for again)
    look(g)
    await reload(g)
    look(g)
    expect(mine(g)).toEqual([])
    expect(saved(g).begun).toEqual(['t:f1'])
  }, 60_000)

  it('is played to its end, gives its reward, and the next begins after it', async () => {
    const g = await told(['t:f1', 't:f2'])
    look(g)
    expect(mine(g)).toEqual(['t:f1_start'])
    const wallet = g.services.get('economy:wallet' as never) as unknown as { bells: { value: number } }
    const had = wallet.bells.value
    command(g, 'lighthouse', 'next')
    expect(done(g)).toEqual(['t:f1q1'])
    command(g, 'lighthouse', 'next')
    expect(done(g)).toEqual(['t:f1q1', 't:f1q2'])
    expect(mine(g)).toEqual(['t:f1_start', 't:f1_end', 't:f2_start'])
    expect(wallet.bells.value - had).toBe(100)
  }, 60_000)

  it('that is not open is not played', async () => {
    const g = await told([])
    look(g)
    command(g, 'lighthouse', 'next')
    expect(done(g)).toEqual([])
    expect(mine(g)).toEqual([])
  }, 60_000)

  it('is left to the player by the command that tells the whole lighthouse story', async () => {
    const g = await headlessIsland()
    chaptersOf(g)
    await reloadWith(g, 'lighthouse', { ...saved(g), finale: ['t:f1'], begun: [] })
    command(g, 'atlas', 'all')
    expect(saved(g).story.done).toEqual(TOLD)
    look(g)
    expect(mine(g)).toEqual(['t:f1_start'])
  }, 60_000)
})
