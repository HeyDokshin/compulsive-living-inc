/**
 * An island with the neighbours and their stories on it, for tests: both plugins loaded with their real
 * content, the way an island plays them. Scenes, pockets, post, wallet and the recipe book are stand-ins.
 */
import { existsSync, readFileSync } from 'node:fs'
import JSON5 from 'json5'
import stories from '../../src/plugins/stories'
import villagers from '../../src/plugins/villagers'
import type { Entity } from '../../src/sdk'
import { orQuiet } from '../../src/engine/headless/quiet'
import { fakeGame, STAND } from './fakeApi'
import { type Saver } from './saves'

export const POND_FISH = 'collection:crucian'

type Play = { actions?: Record<string, () => void> }
type Choice = [string, () => void]

export const file = (path: string): Array<{ id: string }> => {
  const d = JSON5.parse(readFileSync(new URL(`../../content/${path}.json5`, import.meta.url), 'utf8')) as
    { entries: Array<{ id: string }> } | Array<{ id: string }>
  return Array.isArray(d) ? d : d.entries
}

/** Two plugins on one island; `answer` is what the next talk's question gets ('skip': none at all). */
export function island(over: Record<string, unknown> = {}) {
  const g = fakeGame()
  const savers: Record<string, Saver> = {}
  const commands: Record<string, (args: string[]) => string> = {}
  const played: string[] = []
  const letters: string[] = []
  let answer: 'good' | 'neutral' | 'bad' | 'skip' = 'skip'
  const pockets = new Map<string, number>()
  const wallet = { bells: 0, add: (n: number) => void (wallet.bells += n) }
  const save = { hasData: false, saveNow: () => Promise.resolve(), register: () => {} }
  let loading = ''
  Object.assign(g.api.world as object, { ground: STAND - 1, height: 16, sizeX: 96, sizeZ: 96 })
  Object.assign(g.api.config as object, { onChange: () => {} })
  Object.assign(g.api, {
    save: { ...save, register: (s: Saver) => void (savers[loading] = s) },
    interiors: { current: null, roomAt: () => null, define: () => {} },
    placement: {
      sizeX: 96,
      sizeZ: 96,
      grow: () => 'same',
      find: (near: { x: number; z: number }) => ({ x: Math.floor(near.x), z: Math.floor(near.z), y: STAND }),
      fits: () => STAND,
      clear: () => {},
      mark: () => {},
      relax: <T>(f: (fits: () => number) => T) => f(() => STAND),
    },
    session: { player: 'Тест' },
    engineConfig: { placement: { edge: 2 }, time: { hemisphere: 'north' } },
    render: orQuiet({ views: orQuiet({ setModel: (e: Entity, model: Entity['model']) => void (e.model = model) }) }),
    commands: { register: (c: { name: string; run(a: string[]): string }) => void (commands[c.name] = c.run) },
    ...over,
  })
  g.services['scenes:play'] = {
    play: (id: string, o: Play) => {
      played.push(id)
      if (answer !== 'skip') o.actions?.[`fit:${answer}`]?.()
      return Promise.resolve()
    },
  }
  g.services['mail:box'] = { send: (l: { text: string }) => void letters.push(l.text) }
  g.services['economy:wallet'] = wallet
  const known = new Set<string>()
  g.services['crafting:book'] = { knows: (id: string) => known.has(id), learn: (id: string) => !known.has(id) && !!known.add(id) }
  const count = (id: string) => pockets.get(id) ?? 0
  g.services['items:inventory'] = {
    of: () => ({ slots: [...pockets].map(([id, n]) => (n ? { id, count: n } : null)) }),
    add: (_p: Entity, id: string, n: number) => (pockets.set(id, count(id) + n), 0),
    give: (_p: Entity, id: string, n: number) => (pockets.set(id, count(id) + n), 0),
    remove: (_p: Entity, id: string, n: number) => {
      const took = Math.min(n, count(id))
      pockets.set(id, count(id) - took)
      return took
    },
    spawnDrop: () => {},
  }
  for (const it of [...file('stories/items'), ...file('items/items')]) if (!g.registry('items').has(it.id)) g.registry('items').register(it as never, 'test')
  // the decor pieces' variants are items too (the decor plugin registers them in the game)
  for (const p of file('stories/decor.pieces') as Array<{ id: string; variants?: Array<{ id: string }> }>)
    for (const v of p.variants ?? []) g.registry('items').register({ id: `${p.id}_${v.id}`, name: p.id, stack: 1, tags: [] } as never, 'test')
  // a fish of the pond, as the collection plugin tags what it makes of its species; and one thing of every other kind asked for
  g.registry('items').register({ id: POND_FISH, name: 'x', stack: 1, tags: ['collection:fish', 'collection:fish_pond'] } as never, 'test')
  for (const ch of file('stories/stories.chapters') as unknown as Array<{ task: { ways: Array<{ item?: string }> } }>)
    for (const { item } of ch.task.ways)
      if (item?.startsWith('#') && !g.registry('items').tagged(item).length)
        g.registry('items').register({ id: `${item.slice(1)}_any`, name: 'x', stack: 1, tags: [item.slice(1)] } as never, 'test')

  loading = 'villagers'
  g.load(villagers)
  for (const [registry, path] of [
    ['villagers:personalities', 'villagers/villagers.personalities'],
    ['villagers:moods', 'villagers/villagers.moods'],
    ['villagers:villagers', 'villagers/villagers.villagers'],
  ] as const)
    for (const e of file(path)) g.registry(registry).register(e as never, 'test')
  loading = 'stories'
  g.load(stories)
  for (const e of file('stories/stories.arcs')) g.registry('stories:arcs').register(e as never, 'test')
  for (const e of file('stories/stories.chapters')) g.registry('stories:chapters').register(e as never, 'test')
  for (const [registry, path] of [
    ['stories:crossovers', 'stories/stories.crossovers'],
    ['stories:exchanges', 'stories/stories.exchanges'],
  ] as const)
    if (existsSync(new URL(`../../content/${path}.json5`, import.meta.url))) for (const e of file(path)) g.registry(registry).register(e as never, 'test')
  g.events.emit('content:loaded', {} as never)

  const player = g.player(10)
  const bond = () =>
    g.services['villagers:bond'] as {
      get(id: string): { points: number; hearts: number; met: boolean } | undefined
      ids(): string[]
      respond(id: string, fit: string): void
    }
  const choices = (id: string) => g.hooks.run('villagers:choices', [], { id } as never) as unknown as Choice[]
  const arcs = file('stories/stories.arcs') as unknown as Array<{ id: string; villager: string; order: number }>
  /** The island saved (as JSON) and opened again. */
  const reload = () => {
    const data = Object.fromEntries(Object.entries(savers).map(([k, s]) => [k, JSON.parse(JSON.stringify(s.save()))]))
    for (const [k, s] of Object.entries(savers)) s.load(data[k])
    ;(g.api.save as { hasData: boolean }).hasData = true
    g.events.emit('session:started', { loaded: true, slot: 'test' } as never)
  }
  const start = () => g.events.emit('session:started', { loaded: false, slot: 'test' } as never)
  const settle = () => new Promise((r) => setTimeout(r, 0))
  return {
    ...g,
    savers,
    commands,
    played,
    letters,
    wallet,
    pockets,
    known,
    player,
    bond,
    choices,
    arcs,
    reload,
    start,
    settle,
    answer: (a: typeof answer) => void (answer = a),
  }
}
