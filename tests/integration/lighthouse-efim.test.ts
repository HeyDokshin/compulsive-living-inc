/** Efim is home from the night of the lighthouse on: by the door, once, whatever a save brought. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import JSON5 from 'json5'
import type { HeadlessGame } from '../../src/engine/headless/HeadlessGame'
import type { Entity } from '../../src/engine/types'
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
async function after(seed?: number, before?: (g: HeadlessGame) => void) {
  const g = await headlessIsland(seed)
  before?.(g)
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
  const doorOf = (g: HeadlessGame) => {
    const tower = having(g, 'lighthouse')[0]!
    return { x: Math.floor(tower.transform!.x), z: Math.floor(tower.transform!.z + (tower.blocker?.d ?? 1) / 2) }
  }
  const cellOf = (e: Entity) => ({ x: Math.floor(e.transform!.x), z: Math.floor(e.transform!.z) })
  /** From a cell to the middle of the island, round another. */
  const inland = (g: HeadlessGame, from: { x: number; z: number }, round?: { x: number; z: number }) => {
    const to = { x: Math.floor(g.placement.sizeX / 2), z: Math.floor(g.placement.sizeZ / 2) }
    return g.walk.path(from, {
      to,
      goal: (x, z) => Math.hypot(x - to.x, z - to.z) < 14,
      links: true,
      ...(round && { avoid: (x: number, z: number) => x === round.x && z === round.z }),
    })
  }
  // (on 23 and 606 the cape is a cell wide at the door)
  it.each([5, 11, 9009, 23, 606])('stands beside the door, and nobody has to squeeze past him (island %d)', async (seed) => {
    const g = await after(seed)
    const at = cellOf(efims(g)[0]!)
    const door = doorOf(g)
    expect(at).not.toEqual(door)
    expect(Math.hypot(at.x - door.x, at.z - door.z)).toBeLessThanOrEqual(4)
    expect(g.walk.stand(at.x, at.z)).not.toBeNull()
    expect(inland(g, door)).not.toBeNull()
    expect(inland(g, door, at)).not.toBeNull()
  })
  it.each([5, 9009])('stands in nothing that was put before the door (island %d)', async (seed) => {
    const g = await after(seed, (g) => {
      const { x, z } = doorOf(g)
      g.entities.spawn({ transform: { x: x + 0.5, y: g.world.surfaceY(x, z), z: z + 0.5, rotY: 0 }, blocker: { w: 1, d: 1, h: 1 } })
    })
    const door = doorOf(g)
    expect(g.walk.stand(door.x, door.z)).toBeNull()
    const at = cellOf(efims(g)[0]!)
    expect(at).not.toEqual(door)
    expect(g.walk.stand(at.x, at.z)).not.toBeNull()
    expect(inland(g, at)).not.toBeNull()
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
  it('is gone with the story told anew', async () => {
    const g = await after()
    g.commands
      .all()
      .find((c) => c.name === 'lighthouse')!
      .run(['reset'], g as never)
    expect(efims(g)).toEqual([])
  })
  it('looks at whoever comes, a little to the camera in a talk shown close', async () => {
    const g = await after()
    const [e] = efims(g)
    const p = playerOf(g).transform!
    Object.assign(p, { x: e!.transform!.x + 1.5, z: e!.transform!.z })
    const look = g.scheduler.list().find((s) => s.id === 'lighthouse:efim')!
    for (let i = 0; i < 40; i++) look.run({ dt: 0.05 } as never)
    expect(e!.transform!.rotY).toBeCloseTo(Math.PI / 2)
    vi.spyOn(service(g, 'cutscene:talk'), 'cheat').mockImplementation((to) => to - 0.4)
    for (let i = 0; i < 40; i++) look.run({ dt: 0.05 } as never)
    expect(e!.transform!.rotY).toBeCloseTo(Math.PI / 2 - 0.4)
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
