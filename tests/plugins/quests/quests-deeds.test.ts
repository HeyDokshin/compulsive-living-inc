/** The day's tasks count deeds: whatever plugin tells one, the real quests plugin moves the tasks that ask for it. */
import { expect, it } from 'vitest'
import quests from '../../../src/plugins/quests'
import { fakeGame } from '../../helpers/fakeApi'

interface Saved {
  tasks: Array<{ id: string; progress: number; done: boolean }>
  stats: Record<string, number>
}

function island() {
  const g = fakeGame()
  let saver!: { save(): Saved }
  // (every task there is, every day)
  Object.assign(g.api, { config: { define: (schema: { parse(v: unknown): unknown }) => schema.parse({ daily: 10 }) } })
  Object.assign(g.api, { save: { hasData: false, register: (s: typeof saver) => void (saver ??= s) } })
  g.items({ id: 't:apple', tags: ['core:fruits'] }, { id: 't:stone' }, { id: 't:carp' }, { id: 't:ant' })
  g.registry('interactions').register({ id: 'tools:dig', tags: ['core:digs'] } as never, 'test')
  g.load(quests)
  const task = (id: string, track: string, goal: number, params?: Record<string, unknown>) =>
    g.registry('quests:tasks').register({ id, text: id, track, params, count: [goal, goal], points: 10, weight: 1 } as never, 'test')
  task('t:fish', 'catch', 2, { kind: 'fish' })
  task('t:fruit', 'pick', 3, { tag: '#core:fruits' })
  task('t:dig', 'interact', 1, { ids: ['#core:digs'] })
  task('t:talk', 'talk', 2)
  task('t:pave', 'pave', 2)
  // (a kind no plugin of the game knows of: a mod tells it, a mod's task asks for it)
  task('t:dance', 'mymod:dance', 2)
  const me = g.player(4)
  const progress = () => Object.fromEntries(saver.save().tasks.map((t) => [t.id, t.done ? 'done' : t.progress]))
  return { g, me, progress, stats: () => saver.save().stats }
}

it("a deed moves the tasks that ask for it: by a fact, by a tag, by an action's tag", () => {
  const { g, me, progress, stats } = island()
  g.deeds.did('catch', { actor: me, id: 't:ant', of: 'items', facts: { kind: 'bug' } })
  g.deeds.did('catch', { actor: me, id: 't:carp', of: 'items', facts: { kind: 'fish' } })
  g.deeds.did('pick', { actor: me, id: 't:stone', of: 'items', count: 5 })
  g.deeds.did('pick', { actor: me, id: 't:apple', of: 'items', count: 2 })
  // the engine tells of an action done
  g.events.emit('interaction:performed', { id: 'tools:dig', ctx: { actor: me } } as never)
  expect(progress()).toMatchObject({ 't:fish': 1, 't:fruit': 2, 't:dig': 'done', 't:talk': 0, 't:dance': 0 })
  expect(stats()).toMatchObject({ fish: 1, bugs: 1 })
})

it("what a neighbour did is not the player's, and a word with the same neighbour counts once a day", () => {
  const { g, progress, stats } = island()
  g.deeds.did('catch', { actor: g.spawn({ villager: { id: 'v:mila' } } as never), id: 't:carp', of: 'items', facts: { kind: 'fish' } })
  g.deeds.did('talk', { id: 'v:mila' })
  g.deeds.did('talk', { id: 'v:mila' })
  expect(progress()).toMatchObject({ 't:fish': 0, 't:talk': 1 })
  g.deeds.did('talk', { id: 'v:toma' })
  expect(progress()).toMatchObject({ 't:talk': 'done' })
  expect(stats()).toMatchObject({ talks: 3 })
})

it("an action counts by its tag: a mod's way of laying a path is a path laid", () => {
  const { g, me, progress, stats } = island()
  g.registry('interactions').register({ id: 'mymod:cobble', tags: ['core:paving'] } as never, 'test')
  g.events.emit('interaction:performed', { id: 'mymod:cobble', ctx: { actor: me } } as never)
  g.events.emit('interaction:performed', { id: 'tools:dig', ctx: { actor: me } } as never)
  expect(progress()).toMatchObject({ 't:pave': 1 })
  expect(stats()).toMatchObject({ paved: 1 })
})

it("a mod's deed counts like the game's own, with nothing in the quests plugin knowing of it", () => {
  const { g, me, progress } = island()
  g.deeds.did('mymod:dance', { actor: me })
  g.deeds.did('mymod:sing', { actor: me })
  expect(progress()).toMatchObject({ 't:dance': 1 })
  g.deeds.did('mymod:dance', { actor: me })
  expect(progress()).toMatchObject({ 't:dance': 'done' })
})
