/** What was left undone when the game was closed — a first day, a piece of news — is done once, at the right time and place. */
import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import { Title } from '../../src/engine/session/Title'
import { orQuiet } from '../../src/engine/headless/quiet'
import { swapIsland, ISLAND_SLOT } from '../../src/engine/session/oneIsland'
import type { Game } from '../../src/engine/Game'
import { clock, goInto, headlessIsland, reload, savedOf } from '../helpers/headlessIsland'

beforeEach(() => clock(2026, 5, 1))
afterEach(() => vi.useRealTimers())

it('an unbegun island swapped in from the in-game menu begins at once, not after days of play', async () => {
  const g = await headlessIsland()
  await g.sessions.newGame({ seed: 5 }) // the tab is closed here: stored with `begin`
  const store = g.sessions.storage
  const unbegun = (await store.read(ISLAND_SLOT))!
  // another island of an older version is played instead (swapped in on the title)
  const other = structuredClone(unbegun)
  delete other.meta.begin
  await store.write({ ...other, meta: { ...other.meta, slot: 'slot2', name: 'Other', createdAt: 1 } })
  await swapIsland(store, 'slot2')
  await g.sessions.load()
  const created: unknown[] = []
  g.events.on('session:created', (e) => void created.push(e))
  Object.assign(g, { title: { visible: { value: false } } }) // played: no title over it
  // SavesTab, in the game: swapIn (its storage part), then sm.load()
  await swapIsland(store, 'slot2')
  await g.sessions.load()
  const atLoad = created.length
  g.days(3)
  await reload(g)
  // to the title and "Continue"
  const game = orQuiet({
    sessions: g.sessions,
    ui: { cover: { value: null }, close() {} },
    camera: {},
    engineConfig: { title: {} },
    events: g.events,
    entities: g.entities,
    renderer: orQuiet({}),
  })
  const title = new Title(game as unknown as Game)
  title.show()
  title.play()
  expect({ atLoad, later: created.length - atLoad }).toEqual({ atLoad: 1, later: 0 })
}, 90_000)

it('news left untold, loaded in a room: told outdoors, at the height of the island', async () => {
  const g = await headlessIsland()
  const s = savedOf<{ projects: Record<string, { route: { x: number; z: number }[] }> }>(g, 'projects').projects
  const id = 'projects:shore_trail'
  const heights = s[id]!.route.map((c) => g.world.surfaceY(c.x, c.z))
  goInto(g, 'house:home')
  await g.sessions.save()
  const save = (await g.sessions.storage.read(ISLAND_SLOT))!
  const p = (save.plugins['projects']!.data as { projects: Record<string, object> }).projects[id]!
  Object.assign(p, { started: true, stage: 1, shown: 1, told: 0 })
  await g.sessions.storage.write(save)
  const seen: Array<{ y: number }> = []
  // the real service, watched
  const provide = g.services.provide.bind(g.services)
  vi.spyOn(g.services, 'provide').mockImplementation(((n: string, v: never, ...r: never[]) => {
    if (n === 'scenes:play') {
      const sv = v as { tell(n: unknown): unknown }
      const tell = sv.tell
      sv.tell = (news: unknown) => (
        (news as { topic: string }).topic === 'projects' && seen.push((news as { facts: { place: { y: number } } }).facts.place),
        tell(news)
      )
    }
    return (provide as (...a: unknown[]) => unknown)(n, v, ...r)
  }) as never)
  await g.sessions.load()
  expect(seen).toHaveLength(0)
  goInto(g, null)
  for (let i = 0; i < 40; i++) g.tick(0.1)
  expect(seen).toHaveLength(1)
  expect(seen[0]!.y).toBeGreaterThanOrEqual(Math.min(...heights))
}, 90_000)
