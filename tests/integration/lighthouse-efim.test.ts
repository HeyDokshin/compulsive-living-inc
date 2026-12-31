/** Efim is home from the night of the lighthouse on: by the door, once, whatever a save brought. */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import JSON5 from 'json5'
import type { HeadlessGame } from '../../src/engine/headless/HeadlessGame'
import type { Entity } from '../../src/engine/types'
import type { Saved } from '../../src/plugins/lighthouse'
import { action, clock, goInto, having, headlessIsland, playerOf, reload, reloadWith, savedOf, service } from '../helpers/headlessIsland'
import quests from '../../content/lighthouse/lighthouse.quests.json5?raw'

beforeEach(() => clock(2026, 5, 1))
afterEach(() => void vi.useRealTimers())

const NIGHT = 'lighthouse:f3_night'
/** The game's own quests and that night's, the last of the story's (its own chapter is not written yet). */
const QUESTS = 'content/lighthouse/lighthouse.quests.json5'
const all = JSON5.parse(quests) as { entries: Array<{ id: string; chapter: string }> }
const BEFORE = all.entries.filter((q) => q.chapter.startsWith('lighthouse:c')).length
all.entries.push(Object.assign({ id: NIGHT, chapter: 'lighthouse:c4' }, { order: 99, title: 'lh.q.craft', track: 'craft', count: 1 }))
const FILES = { [QUESTS]: JSON.stringify(all) }

const efims = (g: HeadlessGame) => having(g, 'lightkeeper')
const story = (g: HeadlessGame, ...args: string[]) =>
  g.commands
    .all()
    .find((c) => c.name === 'lighthouse')!
    .run(args, g as never)
const done = (g: HeadlessGame) => savedOf<Saved>(g, 'lighthouse').story.done
/** The story told as far as that night: it is the next quest to do. */
function toNight(g: HeadlessGame) {
  story(g, 'start')
  for (let i = 0; i < BEFORE; i++) story(g, 'next')
}
/** An island where the night has been: made once, and nothing loaded again (an island takes GitHub's machines three seconds). */
async function after(seed?: number, before?: (g: HeadlessGame) => void) {
  const g = await headlessIsland(seed, FILES)
  before?.(g)
  toNight(g)
  story(g, 'next')
  return g
}

describe('Efim', () => {
  it('is not here before that night', async () => {
    expect(efims(await headlessIsland())).toEqual([])
  })
  it('comes with it, there and then', async () => {
    const g = await headlessIsland(undefined, FILES)
    toNight(g)
    expect(done(g)).toHaveLength(BEFORE)
    expect(efims(g)).toEqual([])
    story(g, 'next')
    expect(done(g)).toContain(NIGHT)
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
  it('is gone with the story told anew', async () => {
    const g = await after()
    expect(efims(g)).toHaveLength(1)
    story(g, 'reset')
    expect(efims(g)).toEqual([])
  })
  it('looks at whoever comes, a little to the camera in a talk with him shown close', async () => {
    const g = await after()
    const [e] = efims(g)
    const p = playerOf(g).transform!
    Object.assign(p, { x: e!.transform!.x + 1.5, z: e!.transform!.z })
    const look = g.scheduler.list().find((s) => s.id === 'lighthouse:efim')!
    for (let i = 0; i < 40; i++) look.run({ dt: 0.05 } as never)
    expect(e!.transform!.rotY).toBeCloseTo(Math.PI / 2)
    const talk = service(g, 'cutscene:talk')
    vi.spyOn(talk, 'cheat').mockImplementation((to) => to - 0.4)
    talk.begin(having(g, 'villager')[0]!) // (somebody else's: it is no matter of his)
    for (let i = 0; i < 40; i++) look.run({ dt: 0.05 } as never)
    expect(e!.transform!.rotY).toBeCloseTo(Math.PI / 2)
    talk.begin(e!)
    for (let i = 0; i < 40; i++) look.run({ dt: 0.05 } as never)
    expect(e!.transform!.rotY).toBeCloseTo(Math.PI / 2 - 0.4)
  })
  it('is drawn by a character model, and fidgets in his own way', async () => {
    let habits: unknown
    const g = await after(undefined, (made) => {
      const pose = service(made, 'characters:pose')
      vi.spyOn(pose, 'habits').mockImplementation((e, h) => void ('lightkeeper' in e && (habits = h)))
    })
    const [e] = efims(g)
    expect(e!.model).toMatchObject({ shape: 'skinned', ref: 'workshops:lukyan', scale: 0.95, wear: { hat: 'worn:captain_cap' } })
    expect(habits).toMatchObject({ tempo: 0.8 })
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

// (one island for both, made and loaded before the tests: each step has a time of its own)
describe('Efim in a save', () => {
  let g: HeadlessGame
  beforeAll(async () => {
    clock(2026, 5, 1)
    g = await after()
  })
  // (as in a save made before he had his cap)
  beforeAll(() => {
    efims(g)[0]!.model!.wear = undefined
    return reload(g)
  })
  it('is one after a load, and after a room, his cap on', () => {
    expect(efims(g)).toHaveLength(1)
    expect(efims(g)[0]!.model!.wear).toEqual({ hat: 'worn:captain_cap' })
    goInto(g, 'house')
    goInto(g, null)
    expect(efims(g)).toHaveLength(1)
  })
  describe('of an island whose night has not been', () => {
    beforeAll(async () => {
      clock(2026, 5, 1)
      const s = savedOf<Saved>(g, 'lighthouse')
      await reloadWith(g, 'lighthouse', { ...s, story: { ...s.story, done: [] } })
    })
    it('is gone, though the save has him', () => {
      expect(done(g)).toEqual([])
      expect(efims(g)).toEqual([])
    })
  })
})
