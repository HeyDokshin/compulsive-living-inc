import { expect, it, vi } from 'vitest'
import JSON5 from 'json5'
import type { ZodType } from 'zod'
import { Deeds } from '../../../src/engine/deeds/Deeds'
import { EventBus } from '../../../src/engine/events/EventBus'
import { Hooks } from '../../../src/engine/events/Hooks'
import { Registry } from '../../../src/engine/registry/Registry'
import { RandomStreams } from '../../../src/engine/util/RandomStreams'
import type { GameEvents, GameHooks } from '../../../src/engine/types'
import type { PluginApi } from '../../../src/sdk'
import villagers from '../../../src/plugins/villagers'
import { Config } from '../../../src/plugins/villagers/config'
import { hearts } from '../../../src/plugins/villagers/talk'
import stories from '../../../src/plugins/stories'
import { nothing } from '../../helpers/fakeApi'
import { upgrade } from '../../helpers/saves'

const data = import.meta.glob<string>('../../../content/{stories,villagers}/*.json5', { query: '?raw', import: 'default', eager: true })
const id = 'villagers:ponchik'
const arc = 'stories:ponchik'
/** What an answer in a talk does to the friendship, as the plugin has it. */
const POINTS = Config.parse({}).answerPoints
type Chapter = { id: string; arc: string; reward: { bells?: number; recipe?: string } }
interface Save<T> {
  save(): T
  load(d: unknown): void
  version: number
  migrations?: Record<number, (d: unknown) => unknown>
}
type People = {
  residents: Record<string, { points: number; level: number; today: { day: number; mood: string; outfit?: string } }>
  past: Record<string, unknown>
}
type Progress = {
  arcs: Record<string, { started: boolean; done: number; ending?: string; answers: Record<string, string>; progress: number[] }>
  goals: Record<string, Record<number, { x: number; z: number }>>
}

function island(realSites = false, reply?: 'good' | 'neutral' | 'bad') {
  const send = vi.fn(),
    learn = vi.fn(() => true),
    remove = vi.fn()
  const slots: Array<{ id: string; count: number }> = []
  const actor = { transform: { x: 15, y: 3, z: 15 } }
  let visit: ((ctx: { dt: number }) => void) | undefined
  const walkTo = (goal: { x: number; z: number }) => {
    actor.transform.x = goal.x + 0.5
    actor.transform.z = goal.z + 0.5
    visit!({ dt: 1 })
  }
  const hooks = new Hooks<GameHooks>(),
    events = new EventBus<GameEvents>()
  const regs = new Map<string, Registry<{ id: string }>>()
  const registry = (key: string, schema?: ZodType<{ id: string }>) => {
    if (!regs.has(key)) regs.set(key, new Registry(key, schema))
    return regs.get(key)!.view('test', (undo) => undo)
  }
  const add = vi.fn(),
    claims = new Set<string>()
  const services = new Map<string, unknown>([
    ['economy:wallet', { add }],
    ['items:inventory', { of: () => ({ slots }), add: vi.fn(() => 0), remove }],
    [
      'scenes:play',
      {
        play: async (_scene: string, opts: { actions: Record<string, () => void> }) => {
          if (reply) opts.actions['fit:' + reply]!()
        },
      },
    ],
    ['mail:box', { send }],
    ['crafting:book', { learn, knows: () => false }],
  ])
  // (each plugin's saver, by the plugin being set up)
  const saves: Record<string, unknown> = {}
  let loading = ''
  const save = { hasData: true, register: (s: unknown) => void (saves[loading] = s), saveNow: vi.fn() }
  const deeds = new Deeds({ has: (key) => regs.has(key), get: (key) => regs.get(key)! })
  events.on('interaction:performed', ({ id, ctx }) => deeds.did('interact', { actor: ctx.actor, id, of: 'interactions' }))
  const own: Record<string, unknown> = {
    deeds,
    random: new RandomStreams().stream('villagers'),
    save,
    session: { player: 'Test' },
    hooks,
    events,
    registry,
    findRegistry: registry,
    createRegistry: registry,
    config: { define: (schema: ZodType) => schema.parse({ leaveChance: 0 }) },
    services: {
      get: (name: string) => services.get(name),
      find: (name: string) => services.get(name),
      provide: (key: string, value: unknown) => services.set(key, value),
    },
    time: { dayIndex: 7, claim: (key: string) => !claims.has(key) && !!claims.add(key) },
    world: { sizeX: 30, sizeZ: 30, seed: 24, surfaceY: () => 3, getBlock: () => 'core:grass' },
    interiors: { current: null, roomAt: () => null, define: () => {} },
    engineConfig: { placement: { edge: 0 } },
    systems: {
      add: (s: { id: string; run: typeof visit }) => {
        if (s.id === 'visits') visit = s.run
      },
    },
    placement: {
      sizeX: 30,
      sizeZ: 30,
      mark: vi.fn(),
      clear: vi.fn(),
      relax: realSites ? (attempt: (fits: () => number) => unknown) => attempt(() => 3) : () => ({ x: 4, z: 5, y: 3 }),
      find: () => ({ x: 4, z: 7, y: 3 }),
    },
    entities: { query: (key: string) => (key === 'player' ? [actor] : []), player: () => actor, spawn: (x: unknown) => x },
  }
  const api = new Proxy(own, { get: (o, k) => (k in o ? o[k as string] : nothing) }) as unknown as PluginApi
  loading = 'villagers'
  villagers.setup!(api)
  loading = 'stories'
  stories.setup!(api)
  for (const [path, raw] of Object.entries(data)) {
    const key = path.split('/').pop()!.replace('.json5', '').replace('.', ':')
    if (!regs.has(key) && key !== 'models') continue
    const parsed = JSON5.parse(raw)
    for (const row of Array.isArray(parsed) ? parsed : parsed.entries) registry(key).register(row)
  }
  const people = saves['villagers'] as Save<People>,
    story = saves['stories'] as Save<Progress>
  const chapters = regs.get('stories:chapters')!.all() as unknown as Chapter[]
  const enter = () => events.emit('session:started', { loaded: save.hasData, slot: 'test' })
  const choices = (who = id) => hooks.run('villagers:choices', [], { id: who, npc: {} as never })
  const choose = async (who = id) => {
    choices(who)[0]![1]()
    await new Promise((resolve) => setTimeout(resolve))
  }
  const invite = (who: string) => (services.get('villagers:bond') as { invite(id: string): boolean }).invite(who)
  return { hooks, events, save, enter, people, story, choose, add, walkTo, choices, send, learn, slots, remove, registry, chapters, invite }
}

it('migrates v1 friendships, keeps the saved look and respects unfinished stories at night', () => {
  const { people, enter, hooks } = island()
  people.load(upgrade(people, { residents: { [id]: { points: 42 } } }))
  enter()
  const state = JSON.parse(JSON.stringify(people.save()))
  expect(state.past).toEqual({})
  expect(state.residents[id].points).toBe(42)
  expect(state.residents[id].level).toBe(hearts(42))
  expect(state.residents[id].today.day).toBe(7)
  state.residents[id].today.mood = 'villagers:calm'
  state.residents[id].today.outfit = 'villagers:outfit_moss'
  people.load(state)
  enter()
  expect(people.save().residents[id]!.today).toEqual({ day: 7, mood: 'villagers:calm', outfit: 'villagers:outfit_moss' })
  expect(hooks.run('villagers:mayWake', false, { id })).toBe(true)
  expect(hooks.run('villagers:mayLeave', true, { id })).toBe(false)
})

it('counts a skipped scene as neutral, restores progress and pays only once across a replay', async () => {
  const { people, story, choose, add, chapters } = island()
  people.load(upgrade(people, { residents: { [id]: { points: 42 } } }))
  await choose()
  const saved = JSON.parse(JSON.stringify(story.save()))
  expect(saved.arcs[arc].answers[arc + '_1']).toBe('neutral')
  expect(people.save().residents[id]!.points).toBe(42 + POINTS.neutral)
  saved.arcs[arc].progress = [1]
  for (let i = 0; i < 2; i++) {
    story.load(structuredClone(saved))
    expect(story.save().arcs[arc]!.started).toBe(true)
    await choose()
    expect(story.save().arcs[arc]!.done).toBe(1)
  }
  const reward = chapters.find((ch) => ch.id === arc + '_1')!.reward.bells
  expect(reward).toBeGreaterThan(0)
  expect(add).toHaveBeenCalledExactlyOnceWith(reward)
})

it('starts with a mix of neighbours and fills the island to ten, those with a story included', () => {
  const { save, enter, people, hooks, events } = island()
  save.hasData = false
  enter()
  const first = hooks.run('villagers:first', [], {} as never)
  const starters = Object.keys(people.save().residents)
  expect(starters.filter((k) => first.includes(k))).toHaveLength(2)
  expect(starters).toHaveLength(3)
  for (let dayIndex = 10; dayIndex <= 300; dayIndex += 10) {
    events.emit('time:day', { dayIndex, catchUp: true } as never)
    expect(Object.keys(people.save().residents).length).toBeLessThanOrEqual(10)
  }
  // (sixteen have a story: the island holds ten, the rest wait for a place)
  expect(Object.keys(people.save().residents)).toHaveLength(10)
})

it('adds destinations to an old finale without replacing an existing marker or answer', () => {
  const { story, enter } = island(true)
  story.load({ arcs: { [arc]: { done: 2, started: true, answers: { [arc + '_3']: 'bad' } } }, goals: { [arc]: { 2: { x: 8, z: 9 } } } })
  enter()
  expect(story.save().goals[arc]).toMatchObject({ 2: { x: 8, z: 9 }, 3: { fallback: true } })
  expect(story.save().arcs[arc]!.answers[arc + '_3']).toBe('bad')
})

it('keeps the bond after moving out and back in', () => {
  const { people, events, invite } = island()
  people.load(upgrade(people, { residents: { [id]: { points: 42, leaving: 8 } }, nextArrival: 30 }))
  events.emit('time:day', { dayIndex: 8, catchUp: true } as never)
  expect(people.save().past[id]).toMatchObject({ points: 42 })
  expect(people.save().residents[id]).toBeUndefined()
  expect(invite(id)).toBe(true)
  expect(people.save().residents[id]!.points).toBe(42)
  expect(people.save().past[id]).toBeUndefined()
})

it('requires a separate visit for each ending even on an island without groves, rivers or flowers', async () => {
  const { story, enter, choose, hooks, walkTo, chapters } = island(true)
  const residents = hooks.run('villagers:first', [], {} as never)
  // everyone with a story of their own
  expect(residents).toHaveLength(new Set(chapters.map((ch) => ch.arc)).size)
  for (const who of residents) {
    const key = who.replace('villagers:', 'stories:')
    for (const ending of ['a', 'b']) {
      story.load({ arcs: { [key]: { done: 2, started: true } } })
      enter()
      const goals = story.save().goals[key]!
      expect(Object.keys(goals), key).toEqual(['2', '3'])
      const index = ending === 'a' ? 2 : 3
      walkTo(goals[index]!)
      const saved = JSON.parse(JSON.stringify(story.save()))
      expect(saved.arcs[key].progress[index]).toBe(1)
      expect(saved.arcs[key].progress[5 - index] ?? 0).toBe(0)
      story.load(saved)
      enter()
      expect(story.save().goals[key]).toEqual(goals)
      await choose(who)
      expect(story.save().arcs[key], key).toMatchObject({ done: 3, ending })
      expect(hooks.run('villagers:mayLeave', true, { id: who })).toBe(true)
    }
  }
})

it('completes every chapter despite every hurtful answer, retaining penalties, letters and recipes', async () => {
  const { people, story, enter, choose, walkTo, hooks, events, learn, send, chapters } = island(true, 'bad')
  const ids = hooks.run('villagers:first', [], {} as never)
  people.load(upgrade(people, { residents: Object.fromEntries(ids.map((who) => [who, { points: 12 }])) }))
  for (const who of ids) {
    const key = who.replace('villagers:', 'stories:')
    for (let n = 1; n <= 3; n++) {
      await choose(who)
      const progress = JSON.parse(JSON.stringify(story.save()))
      const residents = JSON.parse(JSON.stringify(people.save()))
      people.load(residents)
      story.load(progress)
      enter()
      expect(people.save().residents[who]!.points).toBe(12 + n * POINTS.bad)
      expect(story.save().arcs[key]!.answers[key + '_' + n]).toBe('bad')
      const goal = Object.values(story.save().goals[key]!)[0]
      if (goal) walkTo(goal)
      else for (let i = 0; i < 3; i++) events.emit('interaction:performed', { id: 'nature:shake', ctx: { actor: { player: true } } } as never)
      await choose(who)
      expect(story.save().arcs[key]!.done, key).toBe(n)
    }
  }
  expect(chapters.length).toBeGreaterThan(0)
  expect(send).toHaveBeenCalledTimes(chapters.length)
  // (the second eight tell their recipe in an exchange, not with a chapter)
  const told = new Set(chapters.flatMap((ch) => (ch.reward.recipe ? [ch.reward.recipe] : [])))
  expect(told.size).toBeGreaterThan(0)
  expect(new Set(learn.mock.calls.map((call) => call.at(0)))).toEqual(told)
})

it('does not offer to spend materials when a visit already earned that ending', async () => {
  const { story, choose, choices, slots, remove, registry } = island()
  // what the first way asks for: a pouf of any colour (`#decor:pouf`), as the decor plugin tags its pieces
  registry('items').register({ id: 'decor:pouf_yellow', tags: ['decor:pieces', 'decor:pouf'] } as never)
  slots.push({ id: 'decor:pouf_yellow', count: 1 })
  const goals = { [arc]: { 2: { x: 1, z: 2 }, 3: { x: 10, z: 8 } } }
  const ways = (registry('stories:chapters').get(arc + '_3') as unknown as { task: { ways: Array<{ hand: string }> } }).task.ways
  story.load({ arcs: { [arc]: { done: 2, started: true, progress: [] } }, goals })
  expect(choices().map(([label]) => label)).toEqual([`📖 ${ways[0]!.hand}`])
  story.load({ arcs: { [arc]: { done: 2, started: true, progress: [0, 0, 1, 0] } }, goals })
  expect(choices().map(([label]) => label)).toEqual([`📖 ${ways[2]!.hand}`])
  await choose()
  expect(story.save().arcs[arc]!.ending).toBe('a')
  expect(remove).not.toHaveBeenCalled()
})

it('resumes story arrivals on a legacy island with no arrival date up to ten, without evicting anyone', () => {
  const { people, enter, events, hooks } = island()
  const original = ['kryak', 'kudryashka', 'plombir', 'shishka', 'pyatnyshko', 'pirozhok', 'ugu', 'tuchka'].map((name) => 'villagers:' + name)
  people.load(upgrade(people, { residents: Object.fromEntries(original.map((key) => [key, { points: 0, leaving: -1 }])) }))
  enter()
  const first = hooks.run('villagers:first', [], {} as never)
  for (let dayIndex = 10; dayIndex <= 200; dayIndex += 10) events.emit('time:day', { dayIndex, catchUp: true } as never)
  const now = Object.keys(people.save().residents)
  expect(now).toEqual(expect.arrayContaining(original))
  expect(now).toHaveLength(10)
  expect(now.filter((key) => !original.includes(key)).every((key) => first.includes(key))).toBe(true)
})
