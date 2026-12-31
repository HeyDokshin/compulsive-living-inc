/** The finale's chapters are played: their quests come after the lighthouse story, one chapter after another. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import JSON5 from 'json5'
import type { HeadlessGame } from '../../src/engine/headless/HeadlessGame'
import type { Reward, Saved } from '../../src/plugins/lighthouse'
import { action, clock, having, headlessIsland, hold, playerOf, reload, reloadWith, savedOf, service } from '../helpers/headlessIsland'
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

describe('“The light calls”', () => {
  const F1 = 'lighthouse:f1'
  const done1 = (g: HeadlessGame) => saved(g).story.done.filter((q) => q.startsWith('lighthouse:f1_'))
  /** What stands before the lighthouse and presses the button does. */
  const atTower = (g: HeadlessGame) => action(g, 'lighthouse:talk').run({ actor: playerOf(g) } as never)

  it('is played from the signal at night to Efim’s letter, by what every island has', async () => {
    const g = await headlessIsland()
    await reloadWith(g, 'lighthouse', { ...saved(g), story: { ...saved(g).story, started: true, done: TOLD, scenes: [] }, finale: [F1], begun: [] })
    const scenes: string[] = []
    const step = () => {
      look(g)
      for (const s of saved(g).story.scenes) if (!scenes.includes(s)) scenes.push(s)
    }
    step()
    expect(scenes).toEqual(['lighthouse:f1_start'])

    // by day nobody sees a signal
    command(g, 'lighthouse', 'go')
    step()
    expect(done1(g)).toEqual([])
    g.engineConfig.light.time = 21
    step()
    expect(done1(g)).toEqual(['lighthouse:f1_signal'])

    hold(g, 'core:wood', 15)
    atTower(g)
    expect(done1(g)).toContain('lighthouse:f1_wood')

    // (known at every bench from the first day)
    g.deeds.did('craft', { actor: playerOf(g), id: 'crafting:paint', of: 'items' })
    expect(saved(g).story.progress['lighthouse:f1_furnish'] ?? 0).toBe(0)
    for (let i = 0; i < 2; i++) g.deeds.did('craft', { actor: playerOf(g), id: 'decor:stool_natural', of: 'items' })
    expect(done1(g)).toContain('lighthouse:f1_furnish')
    g.deeds.did('cook', { id: 'kitchen:fruit_juice' })
    expect(done1(g)).toContain('lighthouse:f1_supper')

    const letters = () => service(g, 'mail:box').letters.value.filter((l) => l.gift?.item.startsWith('decor:teapot')).length
    expect(letters()).toBe(0)
    step()
    step()
    expect(done1(g)).toHaveLength(5)
    expect(scenes).toEqual(['start', 'signal', 'wood', 'furnish', 'supper', 'end'].map((x) => `lighthouse:f1_${x}`))
    expect(letters()).toBe(1)
    expect(scenes.filter((x) => x.endsWith('_end'))).toHaveLength(1)
  }, 60_000)
})

it('an evening at the tower is not the sunset behind the title', async () => {
  const g = await headlessIsland()
  command(g, 'atlas', 'all')
  await reloadWith(g, 'lighthouse', { finale: ['lighthouse:f1'], begun: ['lighthouse:f1'] })
  const visited = () => saved(g).story.done.includes('lighthouse:f1_signal')
  const tower = having(g, 'lighthouse')[0]!
  Object.assign(playerOf(g).transform!, { x: tower.transform!.x, z: tower.transform!.z + tower.blocker!.d! / 2 + 0.5 })
  const sun = (hour: number) => void (g.engineConfig.light.time = hour)
  // the title: its own light, and the player saved by day at the door
  sun(18.1)
  g.ui.cover.value = { component: () => null } as never
  for (let i = 0; i < 4; i++) look(g)
  expect(visited()).toBe(false)
  // it closes: the light is the island's again a frame later
  g.ui.cover.value = null
  look(g)
  sun(12)
  for (let i = 0; i < 4; i++) look(g)
  expect(visited()).toBe(false)
  sun(19)
  for (let i = 0; i < 2; i++) look(g)
  expect(visited()).toBe(true)
}, 60_000)

describe('“The island gathers”', () => {
  const F2 = 'lighthouse:f2'
  const FIRST = (JSON5.parse(quests) as { entries: Array<{ id: string; chapter: string }> }).entries
    .filter((q) => q.chapter === 'lighthouse:f1')
    .map((q) => q.id)
  const done2 = (g: HeadlessGame) => saved(g).story.done.filter((q) => q.startsWith('lighthouse:f2_'))
  const live = (g: HeadlessGame) => savedOf<{ residents: Record<string, { points: number; met: boolean }>; past: Record<string, unknown> }>(g, 'villagers')
  const letters = (g: HeadlessGame) => service(g, 'mail:box').letters.value
  /** What may be said to them in a talk that concerns the lighthouse. */
  const asks = (g: HeadlessGame, id: string) =>
    (g.hooks as unknown as { run(name: string, value: unknown[], ctx: object): Array<[string, () => void]> })
      .run('villagers:choices', [], { id, npc: undefined })
      .filter(([label]) => label.startsWith('🗼'))
  /** An island at the start of the chapter where exactly these live. */
  async function gathering(here: string[], away: string[] = []) {
    const g = await headlessIsland()
    for (const id of here) if (!live(g).residents[id]) command(g, 'villagers', 'add', id)
    const residents = Object.fromEntries(here.map((id) => [id, live(g).residents[id]!]))
    // (one they only waved to does not write)
    const past = Object.fromEntries(away.map((id) => [id, { points: 200, met: true, photo: false, house: false }]))
    await reloadWith(g, 'villagers', { ...live(g), residents, past: { ...past, 'villagers:zefirka': { points: 0, met: true, photo: false } } })
    expect(Object.keys(live(g).residents).sort()).toEqual([...here].sort())
    const story = { ...saved(g).story, started: true, done: [...TOLD, ...FIRST], scenes: [] }
    await reloadWith(g, 'lighthouse', { ...saved(g), story, finale: ['lighthouse:f1', F2], begun: ['lighthouse:f1'] })
    look(g)
    return g
  }
  const HERE = ['villagers:murka', 'villagers:kryak', 'villagers:tuchka', 'villagers:ugu', 'villagers:bublik']

  it('is played from the first invitation to Efim’s letter', async () => {
    const g = await gathering(HERE)
    const scenes: string[] = []
    const step = () => {
      look(g)
      for (const s of saved(g).story.scenes) if (!scenes.includes(s)) scenes.push(s)
    }
    for (const s of saved(g).story.scenes) scenes.push(s)
    expect(scenes).toEqual(['lighthouse:f2_start'])
    // each is called once, in a talk
    for (const id of HERE.slice(0, 4)) {
      expect(asks(g, id)).toHaveLength(1)
      asks(g, id)[0]![1]()
      expect(asks(g, id)).toEqual([])
      step()
    }
    expect(done2(g)).toEqual(['lighthouse:f2_invite'])
    // whoever was not asked yet still may be
    expect(asks(g, HERE[4]!)).toHaveLength(1)

    for (let i = 0; i < 8; i++) g.deeds.did('pick', { actor: playerOf(g), id: 'core:shell', of: 'items' })
    expect(done2(g)).toContain('lighthouse:f2_path')
    for (let i = 0; i < 3; i++) g.deeds.did('catch', { actor: playerOf(g), id: 'collection:mackerel', of: 'collection:species', facts: { kind: 'fish' } })
    expect(done2(g)).toContain('lighthouse:f2_fish')
    for (let i = 0; i < 2; i++) g.deeds.did('cook', { id: 'kitchen:fruit_juice' })
    expect(done2(g)).toContain('lighthouse:f2_table')
    command(g, 'lighthouse', 'go')
    step()
    expect(done2(g)).toHaveLength(4)
    g.engineConfig.light.time = 21
    step()
    step()
    expect(done2(g)).toHaveLength(5)
    expect(scenes).toEqual(['start', 'invite', 'path', 'fish', 'table', 'end'].map((x) => `lighthouse:f2_${x}`))
    expect(letters(g).filter((l) => l.gift?.item.startsWith('decor:painting'))).toHaveLength(1)
  }, 60_000)

  it('has everyone called on an island of two, and a friend who left writes once', async () => {
    const g = await gathering(HERE.slice(0, 2), ['villagers:pugovka', 'villagers:klever'])
    const from = (id: string) => letters(g).filter((l) => l.fromId === id).length
    expect([from('villagers:pugovka'), from('villagers:klever'), from('villagers:zefirka')]).toEqual([1, 1, 0])
    // (their letters do not stand for a talk with those who live here)
    expect(done2(g)).toEqual([])
    asks(g, HERE[0]!)[0]![1]()
    await reload(g)
    look(g)
    expect(done2(g)).toEqual([])
    expect(asks(g, HERE[0]!)).toEqual([])
    asks(g, HERE[1]!)[0]![1]()
    look(g)
    expect(done2(g)).toEqual(['lighthouse:f2_invite'])
    expect([from('villagers:pugovka'), from('villagers:klever')]).toEqual([1, 1])
  }, 60_000)

  it('lets a friend who wrote and then came back be called too', async () => {
    const back = 'villagers:pugovka'
    const g = await gathering(HERE.slice(0, 2), [back])
    expect(saved(g).guests).toEqual({ [back]: 'writes' })
    command(g, 'villagers', 'add', back)
    for (const id of HERE.slice(0, 2)) asks(g, id)[0]![1]()
    look(g)
    // they live here again, and have not been asked yet
    expect(done2(g)).toEqual([])
    expect(asks(g, back)).toHaveLength(1)
    asks(g, back)[0]![1]()
    look(g)
    expect(done2(g)).toEqual(['lighthouse:f2_invite'])
    expect(saved(g).guests[back]).toBe('comes')
  }, 60_000)

  it('is not spoken of before its time', async () => {
    const g = await headlessIsland()
    const id = Object.keys(live(g).residents)[0] ?? 'villagers:murka'
    if (!live(g).residents[id]) command(g, 'villagers', 'add', id)
    expect(asks(g, id)).toEqual([])
  }, 60_000)

  it('has a word and a thing of their own for every neighbour of the game', async () => {
    const g = await headlessIsland()
    const all = <T>(name: string) => (g.registries.get(name as never) as unknown as { all(): T[] }).all()
    const guests = all<{ villager: string; brings: string; say: string }>('lighthouse:guests')
    expect(guests.map((x) => x.villager).sort()).toEqual(
      all<{ id: string }>('villagers:villagers')
        .map((v) => v.id)
        .sort(),
    )
    expect(new Set(guests.flatMap((x) => [x.brings, x.say])).size).toBe(guests.length * 2)
  }, 60_000)
})

describe('the finale’s content', () => {
  it('names only scenes and things that there are', async () => {
    const g = await headlessIsland()
    const all = <T>(name: string) => (g.registries.get(name as never) as unknown as { all(): T[] }).all()
    const has = (name: string, id: string) => (g.registries.get(name as never) as unknown as { has(id: string): boolean }).has(id)
    const played = all<{ id: string; start?: string; end?: string; reward?: Reward; letter?: { gift?: { item: string } } }>('lighthouse:finale').filter((c) =>
      all<{ chapter: string }>('lighthouse:quests').some((q) => q.chapter === c.id),
    )
    expect(played.map((c) => c.id)).toEqual(['lighthouse:f1', 'lighthouse:f2', 'lighthouse:f3'])
    for (const c of played) {
      const quests = all<{ chapter: string; scene?: string }>('lighthouse:quests').filter((q) => q.chapter === c.id)
      for (const s of [c.start, c.end, ...quests.map((q) => q.scene)]) if (s) expect(has('scenes:scripts', s), s).toBe(true)
      for (const i of [...(c.reward?.items ?? []), ...(c.letter?.gift ? [c.letter.gift] : [])]) expect(has('items', i.item), i.item).toBe(true)
    }
  }, 60_000)
})
