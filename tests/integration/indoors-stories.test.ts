/** Neighbours let one in: a chapter of their story may begin and end in their home, as it does outdoors. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { allWith, go, kept, player, reopen, wholeIsland, type Whole } from '../helpers/wholeIsland'

const WHO = 'villagers:ponchik'
const ARC = 'stories:ponchik'
const THEIRS = 'villagers:home_ponchik'
const FIRST = 'Почему не спится'
const POND = 'Я знаю место у пруда'

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 5, 1, 12))
})
afterEach(() => void vi.useRealTimers())

type Kept = { arcs: Record<string, { done: number; started: boolean }>; spots: Record<string, unknown>; goals: Record<string, Record<string, unknown>> }
const story = (g: Whole) => kept<Kept>(g, 'stories')
const choices = (g: Whole) => g.hooks.run('villagers:choices', [], { id: WHO } as never) as unknown as Array<[string, () => void]>
const labels = (g: Whole) => choices(g).map(([l]) => l)
/** The scenes that play, skipped: nothing draws them here. */
const skip = async (g: Whole) => {
  for (let i = 0; i < 4; i++) {
    await new Promise((r) => setTimeout(r, 5))
    ;(g.services.get('scenes:play') as { skip(): void }).skip()
  }
}
const choose = async (g: Whole, text: string) => {
  const choice = choices(g).find(([l]) => l.includes(text))
  expect(choice, `${text} in ${labels(g).join(' | ')}`).toBeDefined()
  choice![1]()
  await skip(g)
}
const goals = (g: Whole) => Object.keys(story(g).goals[ARC] ?? {})
const next = async (g: Whole) => {
  g.commands
    .all()
    .find((c) => c.name === 'stories')!
    .run(['next', 'ponchik'], {} as never)
  await skip(g)
}

it('a chapter begun in their home sends one to a place once outdoors, and counts no visit before it was made', async () => {
  const g = await wholeIsland(4242)
  go(g, THEIRS)
  await choose(g, FIRST)
  expect(story(g).arcs[ARC]!.started).toBe(true)
  const offered = () => labels(g).some((l) => l.includes(POND))
  expect(offered()).toBe(false)
  // the same when the island is saved and opened there
  await reopen(g)
  expect(g.interiors.current).toBe(THEIRS)
  expect(offered()).toBe(false)
  go(g, null)
  expect(goals(g)).toEqual(['0'])
  expect(offered()).toBe(false)
  Object.assign(player(g).transform, { x: (story(g).goals[ARC]![0] as { x: number }).x + 0.5, z: (story(g).goals[ARC]![0] as { z: number }).z + 0.5 })
  g.tick(5)
  g.scheduler.run('frame', { dt: 1, time: 0 } as never)
  expect(offered()).toBe(true)
}, 60_000)

it('a save that has a chapter with its places missing (begun in a room before) gets them outdoors, and no free visit meanwhile', async () => {
  const g = await wholeIsland(4242)
  go(g, THEIRS)
  await choose(g, FIRST)
  await reopen(g, (d) => void ((d.plugins.stories!.data as Kept).goals[ARC] = {}))
  expect(labels(g).some((l) => l.includes(POND))).toBe(false)
  go(g, null)
  expect(goals(g)).toEqual(['0'])
}, 60_000)

it('the last chapter begun in their home has a place for each of its endings', async () => {
  const g = await wholeIsland(4242)
  await next(g)
  await next(g)
  expect(story(g).arcs[ARC]).toMatchObject({ done: 2, started: false })
  go(g, THEIRS)
  await choose(g, '📖')
  expect(story(g).arcs[ARC]!.started).toBe(true)
  go(g, null)
  expect(goals(g)).toEqual(['2', '3'])
}, 60_000)

it.each([
  ['at once', false],
  ['after a save opened there', true],
])(
  'the place earned by a chapter closed in their home stands when one comes out, %s',
  async (_when, saved) => {
    const g = await wholeIsland(4242)
    await choose(g, FIRST)
    const fish = g.items.tagged('#collection:fish_pond')[0]!.id
    ;(g.services.get('items:inventory') as { give(e: unknown, id: string, n: number, o: object): void }).give(player(g), fish, 1, { quiet: true })
    go(g, THEIRS)
    await choose(g, '📖')
    expect(story(g).arcs[ARC]!.done).toBe(1)
    if (saved) await reopen(g)
    expect(allWith(g, 'storySpot')).toHaveLength(0)
    go(g, null)
    expect(Object.keys(story(g).spots)).toContain(ARC)
    expect(allWith(g, 'storySpot')).toHaveLength(2)
  },
  60_000,
)
