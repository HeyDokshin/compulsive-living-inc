/** The finale's chapters over a fake island: what the other plugins tell is counted, a chapter opens once and stays open. */
import JSON5 from 'json5'
import type { VNode } from 'preact'
import { describe, expect, it, vi } from 'vitest'
import { FinalePanel } from '../../../src/plugins/lighthouse/atlas'
import { setupFinale, type LighthouseFinale } from '../../../src/plugins/lighthouse/finaleSetup'
import type { QuestDef } from '../../../src/plugins/lighthouse/defs'
import { freshStory } from '../../../src/plugins/lighthouse/story'
import '../../../src/plugins/lighthouse/finaleStrings'
import '../../../src/plugins/lighthouse/strings'
import { signal, t, ui, type ComponentChildren, type PluginApi } from '../../../src/sdk'
import { button, mount, said, walk } from '../../helpers/component'
import { fakeGame, nothing } from '../../helpers/fakeApi'
import data from '../../../content/lighthouse/lighthouse.finale.json5?raw'

function finale(told = true) {
  const g = fakeGame()
  const saved = signal({ finale: [] as string[], finds: [] as string[] })
  const hearts: Record<string, number> = {}
  const have = { projects: 0, islets: [] as string[], routes: [] as string[], stories: [] as string[], office: 1, stars: 0 }
  let done = told
  g.services['villagers:bond'] = { ids: () => Object.keys(hearts), get: (id: string) => ({ hearts: hearts[id]!, met: true, since: 0 }) }
  g.services['projects:progress'] = { all: () => Array.from({ length: 4 }, (_, i) => ({ id: `p${i}`, stage: 0, stages: 3, done: i < have.projects })) }
  g.services['expeditions:progress'] = { arrived: () => have.islets, notes: () => [], finished: () => have.routes }
  g.services['stories:archive'] = { waiting: () => 0, open: () => {}, ended: () => have.stories }
  g.services['administration:desk'] = { state: { value: { level: have.office } } }
  g.services['rating:island'] = { now: () => ({ stars: have.stars }) }
  const opened: string[] = []
  g.events.on('lighthouse:finale', ({ chapter }) => void opened.push(chapter))
  const api = new Proxy({ ...g.api, id: 'lighthouse' } as object, { get: (o, k) => (k in o ? o[k as never] : nothing) }) as unknown as PluginApi
  setupFinale(api, {
    hearts: () => 3,
    told: () => done,
    finds: () => saved.value.finds.length,
    open: () => saved.value.finale,
    setOpen: (ids) => void (saved.value = { ...saved.value, finale: ids }),
  })
  for (const c of (JSON5.parse(data) as { entries: Array<{ id: string }> }).entries) g.registry('lighthouse:finale').register(c as never, 'test')
  const service = () => g.services['lighthouse:finale'] as LighthouseFinale
  /** Everything the first chapter must have, and one of its optional steps. */
  const first = () => {
    saved.value = { ...saved.value, finds: ['a', 'b', 'c', 'd', 'e', 'f'] }
    Object.assign(hearts, { ada: 3, bo: 4, cy: 2 })
    have.projects = 1
    have.islets = ['x', 'y']
  }
  return { g, saved, hearts, have, opened, service, first, tell: () => void (done = true), api }
}

describe('the finale’s chapters on the island', () => {
  it('count what the other plugins tell: finds, close friends, projects, islets', () => {
    const f = finale()
    f.first()
    const c1 = f.service().chapters()[0]!
    expect(c1.state.steps.filter((s) => !s.optional).map((s) => [s.metric, s.have, s.count])).toEqual([
      ['finds', 6, 6],
      ['friends', 2, 2], // (two hearts are not yet close)
      ['projects', 1, 1],
    ])
    expect(c1.state.ready).toBe(true)
  })

  it('a chapter opens with the new day, once, and is kept', () => {
    const f = finale()
    f.first()
    expect(f.service().open('lighthouse:f1')).toBe(false)
    f.g.day(2)
    expect(f.opened).toEqual(['lighthouse:f1'])
    expect(f.saved.value.finale).toEqual(['lighthouse:f1'])
    expect(f.service().open('lighthouse:f1')).toBe(true)
    f.g.day(3)
    expect(f.opened).toEqual(['lighthouse:f1'])
    // a friend moved away: the chapter stays
    delete f.hearts.ada
    f.g.day(4)
    expect(f.service().open('lighthouse:f1')).toBe(true)
  })

  it('nothing opens before the lighthouse story is told', () => {
    const f = finale(false)
    f.first()
    f.g.day(2)
    expect(f.opened).toEqual([])
    f.tell()
    f.service().check()
    expect(f.opened).toEqual(['lighthouse:f1'])
  })

  it('without an optional step the chapter waits; another optional step will do', () => {
    const f = finale()
    f.first()
    f.have.islets = []
    f.g.day(2)
    expect(f.opened).toEqual([])
    f.have.stories = ['s1', 's2']
    f.g.day(3)
    expect(f.opened).toEqual(['lighthouse:f1'])
  })
})

/** The finale's part of the atlas: its rows, what the chosen chapter says, and how many steps it shows. */
function drawn(some: Partial<Parameters<typeof FinalePanel>[0]> & { finale: LighthouseFinale; told: boolean }) {
  const props = {
    order: [],
    story: freshStory(),
    questTitle: (q: QuestDef) => q.title,
    rewardText: () => 'a lamp',
    night: { been: () => false, credits: () => {} },
    ...some,
  }
  const part = FinalePanel(props) as VNode<object>
  const view = mount(part.type as (p: object) => ComponentChildren, part.props)
  const nodes = () => [...walk(view.render())]
  return {
    rows: nodes().filter((v) => (v.type as unknown) === ui.Row) as unknown as Array<{ props: ui.RowProps }>,
    said: () => said(view.render()).join('\n'),
    press: (label: string) => button(view.render(), label)(),
    steps: () => nodes().filter((v) => (v.type as unknown) === ui.Step).length,
  }
}

describe('the finale in the atlas', () => {
  it('shows each chapter’s steps with what is done, and says which are a choice', () => {
    const f = finale()
    f.first()
    const page = drawn({ finale: f.service(), told: true })
    expect(page.rows.map((r) => r.props.name)).toEqual(['f1', 'f2', 'f3'].map((id, i) => t('lh.chapter', { n: i + 1, title: t(`lh.${id}`) })))
    page.rows[0]!.props.onChoose()
    const words = page.said()
    expect(words).toContain(t('lh.fs.finds', { count: 6 }))
    expect(words).toContain(t('lh.finale.choice', { need: 1 }))
    expect(words).toContain(t('lh.finale.ready'))
    expect(page.steps()).toBe(6)
    // only the chapter to open next shows its steps
    page.rows[2]!.props.onChoose()
    expect(page.steps()).toBe(0)
  })

  it('before the story is told says so', () => {
    const f = finale(false)
    expect(drawn({ finale: f.service(), told: false }).said()).toContain(t('lh.finale.later'))
  })

  it('after the night says that it is over, and its last chapter has the credits to see again', () => {
    const f = finale()
    f.saved.value = { ...f.saved.value, finale: ['lighthouse:f1', 'lighthouse:f2', 'lighthouse:f3'] }
    const credits = vi.fn()
    const page = drawn({ finale: f.service(), told: true, night: { been: () => true, credits } })
    page.rows[0]!.props.onChoose()
    expect(page.said()).toContain(t('lh.finale.over'))
    expect(() => page.press(t('lh.credits'))).toThrow()
    page.rows[2]!.props.onChoose()
    page.press(t('lh.credits'))
    expect(credits).toHaveBeenCalledOnce()
    const before = drawn({ finale: f.service(), told: true })
    before.rows[2]!.props.onChoose()
    expect(() => before.press(t('lh.credits'))).toThrow()
  })

  it('an open chapter shows its quests; without any it says that they are still to come', () => {
    const f = finale()
    f.saved.value = { ...f.saved.value, finale: ['lighthouse:f1', 'lighthouse:f2'] }
    const quest = (id: string, chapter: string) => ({ id, chapter, order: 1, title: `do ${id}`, track: 'craft', count: 1 }) as QuestDef
    const order = [quest('a', 'lighthouse:f1'), quest('b', 'lighthouse:f1'), quest('c', 'lighthouse:f2')]
    const page = drawn({ finale: f.service(), told: true, order, story: { ...freshStory(), started: true, done: ['a'] } })
    expect(page.rows.map((r) => r.props.count)).toEqual(['1/2', '0/1', expect.anything()])
    expect(page.rows[0]!.props.note).toBe('do b')
    page.rows[0]!.props.onChoose()
    expect(page.steps()).toBe(2)
    // the second waits for the first
    page.rows[1]!.props.onChoose()
    expect(page.steps()).toBe(0)
    expect(page.said()).toContain(t('lh.finale.after'))
    const bare = drawn({ finale: f.service(), told: true })
    bare.rows[0]!.props.onChoose()
    expect(bare.said()).toContain(t('lh.finale.open'))
  })
})
