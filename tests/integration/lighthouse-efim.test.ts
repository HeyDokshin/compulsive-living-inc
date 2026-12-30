/** Efim is home from the night of the lighthouse on: by the door, once, whatever a save brought. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import JSON5 from 'json5'
import type { HeadlessGame } from '../../src/engine/headless/HeadlessGame'
import type { Saved } from '../../src/plugins/lighthouse'
import { action, clock, goInto, having, headlessIsland, playerOf, reload, reloadWith, savedOf, service } from '../helpers/headlessIsland'
import quests from '../../content/lighthouse/lighthouse.quests.json5?raw'

beforeEach(() => clock(2026, 5, 1))
afterEach(() => void vi.useRealTimers())

const NIGHT = 'lighthouse:f3_night'
const TOLD = (JSON5.parse(quests) as { entries: Array<{ id: string; chapter: string }> }).entries
  .filter((q) => q.chapter.startsWith('lighthouse:c'))
  .map((q) => q.id)
const efims = (g: HeadlessGame) => having(g, 'lightkeeper')
async function after(seed?: number) {
  const g = await headlessIsland(seed)
  const s = savedOf<Saved>(g, 'lighthouse')
  await reloadWith(g, 'lighthouse', { ...s, story: { ...s.story, started: true, done: [NIGHT], scenes: [] } })
  return g
}

describe('Efim', () => {
  it('is not here before that night', async () => {
    expect(efims(await headlessIsland())).toEqual([])
  })
  it('comes with it, there and then', async () => {
    const g = await headlessIsland()
    // (a chapter of our own with the quest in it: the game's is not written yet)
    const add = (registry: string, e: object) =>
      (g.registries.get(registry as never) as unknown as { register(e: object, by: string): void }).register(e, 'test')
    add('lighthouse:finale', { id: 't:f', order: 100, title: 'lh.f3', need: 0, steps: [] })
    for (const [order, id] of ['t:before', NIGHT].entries())
      add('lighthouse:quests', { id, chapter: 't:f', order, title: 'lh.q.craft', track: 'craft', count: 1 })
    const s = savedOf<Saved>(g, 'lighthouse')
    await reloadWith(g, 'lighthouse', { ...s, story: { ...s.story, started: true, done: TOLD, scenes: [] }, finale: ['t:f'] })
    const craft = () => g.deeds.did('craft', { actor: playerOf(g), id: 'crafting:paint', of: 'items' })
    craft()
    expect(efims(g)).toEqual([])
    craft()
    expect(savedOf<Saved>(g, 'lighthouse').story.done).toContain(NIGHT)
    expect(efims(g)).toHaveLength(1)
  })
  it.each([5, 11, 9009])('stands beside the door, out of its way, where one can come to him (island %d)', async (seed) => {
    const g = await after(seed)
    const [e] = efims(g)
    const tower = having(g, 'lighthouse')[0]!
    const door = { x: Math.floor(tower.transform!.x), z: Math.floor(tower.transform!.z + (tower.blocker?.d ?? 1) / 2) }
    const at = { x: Math.floor(e!.transform!.x), z: Math.floor(e!.transform!.z) }
    expect(at).not.toEqual(door)
    expect(Math.hypot(at.x - door.x, at.z - door.z)).toBeLessThanOrEqual(7)
  })
  it('is one after a load, and after a room', async () => {
    const g = await after()
    await reload(g)
    expect(efims(g)).toHaveLength(1)
    goInto(g, 'house')
    goInto(g, null)
    expect(efims(g)).toHaveLength(1)
  })
  it('is gone from an island whose night has not been, though the save has him', async () => {
    const g = await after()
    const s = savedOf<Saved>(g, 'lighthouse')
    await reloadWith(g, 'lighthouse', { ...s, story: { ...s.story, done: [] } })
    expect(efims(g)).toEqual([])
  })
  it('has a word for the player, and is none of the neighbours', async () => {
    const g = await after()
    const [e] = efims(g)
    action(g, 'lighthouse:efim').run({ actor: playerOf(g), target: e } as never)
    await vi.waitFor(() => expect(service(g, 'scenes:play').current.value).not.toBeNull())
    expect(service(g, 'scenes:play').current.value).toMatch(/^lighthouse:efim_/)
    expect(e!.villager).toBeUndefined()
  })
})
