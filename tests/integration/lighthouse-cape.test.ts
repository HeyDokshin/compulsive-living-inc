/** What the finale's quests make ready at the lighthouse is there to be seen: the way lined with shells, the shared table. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { HeadlessGame } from '../../src/engine/headless/HeadlessGame'
import type { Entity } from '../../src/engine/types'
import type { Saved } from '../../src/plugins/lighthouse'
import { clock, goInto, having, headlessIsland, reload, reloadWith, savedOf } from '../helpers/headlessIsland'

beforeEach(() => clock(2026, 5, 1))
afterEach(() => void vi.useRealTimers())

const PATH = 'lighthouse:f2_path'
const TABLE = 'lighthouse:f2_table'
const story = (g: HeadlessGame, ...args: string[]) =>
  g.commands
    .all()
    .find((c) => c.name === 'lighthouse')!
    .run(args, g as never)
const saved = (g: HeadlessGame) => savedOf<Saved>(g, 'lighthouse')
const things = (g: HeadlessGame, kind: string) => having(g, 'capeThing').filter((e) => e.capeThing!.kind === kind)
const cell = (e: Entity) => ({ x: Math.floor(e.transform!.x), z: Math.floor(e.transform!.z) })
/** An island whose story has come to its last chapter; `not`: without these done. */
async function cape(seed: number, ...not: string[]) {
  const g = await headlessIsland(seed)
  story(g, 'night')
  if (not.length) await reloadWith(g, 'lighthouse', { story: { ...saved(g).story, done: saved(g).story.done.filter((id) => !not.includes(id)) } })
  return g
}
const doorOf = (g: HeadlessGame) => {
  const tower = having(g, 'lighthouse')[0]!
  return { x: Math.floor(tower.transform!.x), z: Math.floor(tower.transform!.z + (tower.blocker?.d ?? 1) / 2) }
}
const inland = (g: HeadlessGame) => {
  const to = { x: Math.floor(g.placement.sizeX / 2), z: Math.floor(g.placement.sizeZ / 2) }
  return g.walk.path(doorOf(g), { to, goal: (x, z) => Math.hypot(x - to.x, z - to.z) < 14, links: true })
}

describe('the cape made ready', () => {
  it('has neither shells nor a table before they are earned, and each with its own quest', async () => {
    const g = await cape(5, PATH, TABLE)
    expect(having(g, 'capeThing')).toEqual([])
    expect(things(await cape(5, TABLE), 'shell').length).toBeGreaterThan(6)
    expect(things(await cape(5, TABLE), 'table')).toEqual([])
    expect(things(await cape(5, PATH), 'table')).toHaveLength(1)
  }, 60_000)

  it('gets them there and then, as the quest is done', async () => {
    const g = await cape(5, PATH, TABLE)
    expect(having(g, 'capeThing')).toEqual([])
    story(g, 'next')
    expect(saved(g).story.done).toContain(PATH)
    expect(things(g, 'shell').length).toBeGreaterThan(6)
    expect(things(g, 'table')).toEqual([])
    story(g, 'next')
    expect(things(g, 'table')).toHaveLength(1)
  }, 60_000)

  it.each([1, 5, 11, 23, 45, 606])(
    'leaves the way to the door and the neighbours their room (island %i)',
    async (seed) => {
      const g = await cape(seed)
      expect(inland(g)).not.toBeNull()
      const way = inland(g)!
      const [table] = things(g, 'table')
      expect(table).toBeDefined()
      expect(way).not.toContainEqual(expect.objectContaining(cell(table!)))
      for (const s of things(g, 'shell')) expect(Math.abs(s.transform!.y - g.walk.floorAt(s.transform!.x, s.transform!.z))).toBeLessThan(0.01)
    },
    60_000,
  )

  it('is laid once, whatever a save brought, and again after a room', async () => {
    const g = await cape(5)
    const count = () => [things(g, 'shell').length, things(g, 'table').length]
    const first = count()
    const at = things(g, 'table').map(cell)
    await reload(g)
    expect(count()).toEqual(first)
    goInto(g, 'home')
    goInto(g, null)
    expect(count()).toEqual(first)
    expect(things(g, 'table').map(cell)).toEqual(at)
  }, 60_000)

  it('is bare again with the story told anew', async () => {
    const g = await cape(5)
    story(g, 'reset')
    expect(having(g, 'capeThing')).toEqual([])
  }, 60_000)
})
