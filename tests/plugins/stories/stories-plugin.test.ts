/**
 * Neighbours' stories as plugins (HEY-163): the stories and the villagers loaded together with their real
 * content, the way an island plays them — a talk and its answer, a deed, a reward, a reload — and what the
 * stories ask of the villagers: who may leave, who wakes for a knock, who moves in over the limit, and the
 * friendship that waits for someone who moved away. Scenes, pockets, post and wallet are stand-ins.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nothing } from '../../helpers/fakeApi'
import { file, island, POND_FISH } from '../../helpers/storyIsland'

type Chapter = { id: string; arc: string; order: number; title: string; task: { ways: Array<{ hand: string }> }; reward: { bells?: number } }
const CHAPTERS = file('stories/stories.chapters') as unknown as Chapter[]
const chapter = (id: string) => CHAPTERS.find((c) => c.id === id)!
const PONCHIK = 'villagers:ponchik'
type Saved = { arcs: Record<string, { done: number; started: boolean; answers: Record<string, string>; ending?: string }> }
type Villagers = {
  residents: Record<string, { points: number; leaving: number; since: number; today?: { day: number; mood?: string } }>
  past: Record<string, { points: number }>
  nextArrival: number
}

/** Pick the conversation choice that starts with this text, and let what it starts play out. */
async function choose(g: ReturnType<typeof island>, who: string, text: string) {
  const c = g.choices(who).find(([label]) => label.includes(text))
  expect(
    c,
    `${who}: «${text}» in ${g
      .choices(who)
      .map(([l]) => l)
      .join(' | ')}`,
  ).toBeDefined()
  c![1]()
  await g.settle()
}
const stories_ = (g: ReturnType<typeof island>) => g.savers['stories']!.save() as Saved
const folk = (g: ReturnType<typeof island>) => g.savers['villagers']!.save() as Villagers

// some plugins write styles and paint on a canvas when they are set up; other test files get the real `document` back
// (put back after every test: `unstubGlobals` in vite.config.ts)
beforeEach(
  () => void vi.stubGlobal('document', { createElement: () => ({ getContext: () => nothing, textContent: '', remove: () => {} }), head: { append: () => {} } }),
)

describe('stories as a plugin (HEY-163)', () => {
  it('plays a chapter: the talk, the deed, the reward and the letter — once, through a reload', async () => {
    const g = island()
    g.start()
    expect(g.bond().ids()).toContain(PONCHIK) // someone with a story to tell comes first
    const ch1 = chapter('stories:ponchik_1')
    await choose(g, PONCHIK, ch1.title)
    expect(g.played).toHaveLength(1)
    expect(stories_(g).arcs['stories:ponchik']).toMatchObject({ done: 0, started: true })

    expect(ch1.task.ways[1]).toMatchObject({ do: 'bring', item: '#collection:fish_pond', count: 1 })
    g.pockets.set(POND_FISH, 1)
    await choose(g, PONCHIK, ch1.task.ways[1]!.hand)
    expect(g.pockets.get(POND_FISH)).toBe(0) // brought
    expect(g.wallet.bells).toBe(ch1.reward.bells)
    expect(g.pockets.get('stories:night_lantern_amber')).toBe(1)
    expect(g.letters).toHaveLength(1)
    expect(g.played.length).toBe(2) // the opening and the closing talk

    g.reload()
    expect(stories_(g).arcs['stories:ponchik']).toMatchObject({ done: 1, started: false })
    // the next chapter is there at once; the first is not offered again
    const labels = g.choices(PONCHIK).map(([l]) => l)
    expect(labels.some((l) => l.includes(chapter('stories:ponchik_2').title))).toBe(true)
    expect(labels.some((l) => l.includes(ch1.title))).toBe(false)

    // told again from the start (the debug reset): the chapter's reward is not given twice
    g.commands['stories']!(['reset', 'ponchik'])
    g.commands['stories']!(['next', 'ponchik'])
    await g.settle()
    expect(stories_(g).arcs['stories:ponchik']!.done).toBe(1)
    expect(g.wallet.bells).toBe(ch1.reward.bells)
    expect(g.pockets.get('stories:night_lantern_amber')).toBe(1)
  })

  it('counts a skipped question as the neutral answer, and a bad one costs a little friendship, never the story', async () => {
    const answered = async (fit: 'good' | 'neutral' | 'bad' | 'skip') => {
      const g = island()
      g.start()
      g.answer(fit)
      folk(g).residents[PONCHIK]!.points = 50 // friends already: there is something to lose
      const before = folk(g).residents[PONCHIK]!.points
      await choose(g, PONCHIK, chapter('stories:ponchik_1').title)
      return { g, gained: folk(g).residents[PONCHIK]!.points - before }
    }
    const skipped = await answered('skip')
    expect(stories_(skipped.g).arcs['stories:ponchik']!.answers).toEqual({ 'stories:ponchik_1': 'neutral' })
    expect(skipped.gained).toBe((await answered('neutral')).gained)
    expect(skipped.gained).toBeLessThan((await answered('good')).gained)
    const before = 0

    const { g: bad, gained } = await answered('bad')
    expect(stories_(bad).arcs['stories:ponchik']).toMatchObject({ started: true, answers: { 'stories:ponchik_1': 'bad' } })
    expect(gained).toBeLessThan(before)
    // and the chapter goes on: what to do is still there
    bad.pockets.set(POND_FISH, 1)
    await choose(bad, PONCHIK, chapter('stories:ponchik_1').task.ways[1]!.hand)
    expect(stories_(bad).arcs['stories:ponchik']!.done).toBe(1)
  })

  it('keeps a neighbour from moving away during their story, and wakes them for a knock at night till it is told', async () => {
    const g = island()
    g.start()
    const mayLeave = () => g.hooks.run('villagers:mayLeave', true, { id: PONCHIK } as never)
    const mayWake = () => g.hooks.run('villagers:mayWake', false, { id: PONCHIK } as never)
    const other =
      g
        .bond()
        .ids()
        .find((id) => !g.arcs.some((a) => a.villager === id)) ?? 'villagers:nobody'
    expect([mayLeave(), mayWake()]).toEqual([false, true])
    expect(g.hooks.run('villagers:mayWake', false, { id: other } as never)).toBe(false) // without a story: asleep is asleep
    for (const ending of ['a', 'a', 'a']) {
      g.commands['stories']!(['next', 'ponchik', ending])
      await g.settle()
    }
    expect(stories_(g).arcs['stories:ponchik']).toMatchObject({ done: 3, ending: 'a' })
    expect([mayLeave(), mayWake()]).toEqual([true, false])
  })
})

describe('villagers with stories (HEY-163)', () => {
  /** Nobody thinks of leaving (the plugin rolls it with `api.random`, by its `leaveChance`). */
  const STAYING = {
    config: { onChange: () => {}, define: (schema: { parse(v: unknown): object }) => ({ ...schema.parse({}), leaveChance: 0 }) },
  }
  const NOT_STORY = (g: ReturnType<typeof island>) =>
    (file('villagers/villagers.villagers') as Array<{ id: string }>).map((v) => v.id).filter((id) => !g.arcs.some((a) => a.villager === id))

  it('lets a neighbour with a story move in over the limit of eight on an old full island', () => {
    const g = island(STAYING)
    // (only seven neighbours have no story of their own: the eighth has one)
    const eight = [...NOT_STORY(g), g.arcs[0]!.villager].slice(0, 8)
    expect(eight).toHaveLength(8)
    const residents = Object.fromEntries(
      eight.map((id) => [
        id,
        { points: 10, met: true, talkDay: -1, giftDay: -1, gifts: 0, request: null, requestDay: -1, photo: false, since: 1, leaving: -1 },
      ]),
    )
    g.savers['villagers']!.load({ residents, nextArrival: 101, news: [], past: {} })
    ;(g.api.save as { hasData: boolean }).hasData = true
    g.events.emit('session:started', { loaded: true, slot: 'test' } as never)
    g.day(101)
    const now = Object.keys(folk(g).residents)
    expect(now).toHaveLength(9)
    expect(g.arcs.map((a) => a.villager)).toContain(now.find((id) => !eight.includes(id)))
  })

  it('keeps the friendship of someone who moved away for when they come back', () => {
    const g = island(STAYING)
    const base = { met: true, talkDay: -1, giftDay: -1, gifts: 0, request: null, requestDay: -1, photo: false, since: 1 }
    g.savers['villagers']!.load({ residents: { [PONCHIK]: { ...base, points: 120, leaving: 101 } }, nextArrival: 102, news: [], past: {} })
    ;(g.api.save as { hasData: boolean }).hasData = true
    g.events.emit('session:started', { loaded: true, slot: 'test' } as never)
    g.day(101)
    expect(folk(g).residents[PONCHIK]).toBeUndefined()
    expect(folk(g).past[PONCHIK]!.points).toBe(120)
    // their story isn't told: they are among the first to come, and come back as friends
    for (let day = 102; day < 140 && !folk(g).residents[PONCHIK]; day++) g.day(day)
    expect(folk(g).residents[PONCHIK]!.points).toBe(120)
    expect(folk(g).past[PONCHIK]).toBeUndefined()
  })

  it('keeps the mood of the day across a reload, and wakes up to a new one the next day', () => {
    const g = island()
    g.start()
    const today = () => Object.fromEntries(Object.entries(folk(g).residents).map(([id, r]) => [id, r.today]))
    const was = JSON.parse(JSON.stringify(today()))
    expect(Object.values(was).every((t) => (t as { day: number }).day === 100)).toBe(true)
    g.reload()
    expect(today()).toEqual(was)
    g.day(101)
    expect(Object.values(today()).every((t) => t!.day === 101)).toBe(true)
    g.day(100) // back to the same day: the same faces
    expect(today()).toEqual(was)
  })
})

describe('three answers on screen (HEY-163)', () => {
  it('draws all three answer buttons alike, the usual menu marks the first', async () => {
    const { Choices } = await import('../../../src/engine/ui/components')
    const items: Array<[string, () => void]> = [
      ['a', () => {}],
      ['b', () => {}],
      ['c', () => {}],
    ]
    const secondary = (even: boolean) =>
      (Choices({ items, even }) as unknown as { props: { children: Array<{ props: { secondary: boolean } }> } }).props.children.map((b) => b.props.secondary)
    expect(secondary(true)).toEqual([true, true, true])
    expect(secondary(false)).toEqual([false, true, true])
  })

  it('wraps a long answer inside the screen', async () => {
    const { UI_CSS } = await import('../../../src/engine/ui/theme')
    const rule = /\.cl-choices \.cl-btn \{([^}]*)\}/.exec(UI_CSS)?.[1] ?? ''
    expect(rule).toMatch(/overflow-wrap:\s*anywhere/)
    expect(rule).toMatch(/max-width:\s*100%/)
    expect(rule).not.toMatch(/white-space:\s*nowrap/)
  })
})
