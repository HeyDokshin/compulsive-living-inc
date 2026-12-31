/** Efim is home from the night of the lighthouse on: by the door, once, whatever a save brought. */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import JSON5 from 'json5'
import type { HeadlessGame } from '../../src/engine/headless/HeadlessGame'
import type { Entity } from '../../src/engine/types'
import type { Saved } from '../../src/plugins/lighthouse'
import { action, clock, goInto, having, headlessIsland, playerOf, reload, reloadWith, savedOf, service } from '../helpers/headlessIsland'
import quests from '../../content/lighthouse/lighthouse.quests.json5?raw'

beforeAll(() => clock(2026, 5, 1))
afterAll(() => void vi.useRealTimers())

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
/** (Without the map of the island: painting it takes about a second.) */
const island = (seed?: number) => headlessIsland(seed, FILES, ['minimap'])
/** The night has been: he is here. */
function after(g: HeadlessGame) {
  toNight(g)
  story(g, 'next')
}

// (one island for all that is asked of it, the story told anew where that is needed: to make one takes seconds;
//  on 23 and 606 the cape is a cell wide at the door)
describe.each([5, 11, 9009, 23, 606])('Efim on island %d', (seed) => {
  let g: HeadlessGame
  beforeAll(async () => {
    g = await island(seed)
  }, 60_000)

  it('is not here before that night, and comes with it, there and then', () => {
    expect(efims(g)).toEqual([])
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
  it('stands beside the door, and nobody has to squeeze past him', () => {
    const at = cellOf(efims(g)[0]!)
    const door = doorOf(g)
    expect(at).not.toEqual(door)
    expect(Math.hypot(at.x - door.x, at.z - door.z)).toBeLessThanOrEqual(4)
    expect(g.walk.stand(at.x, at.z)).not.toBeNull()
    expect(inland(g, door)).not.toBeNull()
    expect(inland(g, door, at)).not.toBeNull()
  })
  it('is gone with the story told anew', () => {
    story(g, 'reset')
    expect(efims(g)).toEqual([])
  })
  it.runIf([5, 9009].includes(seed))('stands in nothing that was put before the door', () => {
    const door = doorOf(g)
    const { x, z } = door
    const put = g.entities.spawn({ transform: { x: x + 0.5, y: g.world.surfaceY(x, z), z: z + 0.5, rotY: 0 }, blocker: { w: 1, d: 1, h: 1 } })
    after(g)
    expect(g.walk.stand(door.x, door.z)).toBeNull()
    const at = cellOf(efims(g)[0]!)
    expect(at).not.toEqual(door)
    expect(g.walk.stand(at.x, at.z)).not.toBeNull()
    expect(inland(g, at)).not.toBeNull()
    g.entities.despawn(put)
  })
})

describe('Efim', () => {
  let g: HeadlessGame
  let habits: unknown
  beforeAll(async () => {
    g = await island()
    const pose = service(g, 'characters:pose')
    vi.spyOn(pose, 'habits').mockImplementation((e, h) => void ('lightkeeper' in e && (habits = h)))
    after(g)
  }, 60_000)
  it('looks at whoever comes, a little to the camera in a talk with him shown close', () => {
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
  it('is drawn by a character model, and fidgets in his own way', () => {
    const [e] = efims(g)
    expect(e!.model).toMatchObject({ shape: 'skinned', ref: 'workshops:lukyan', scale: 0.95, wear: { hat: 'worn:captain_cap' } })
    expect(habits).toMatchObject({ tempo: 0.8 })
  })
  it('has a word for the player, and is none of the neighbours', async () => {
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
    g = await island()
    after(g)
  }, 60_000)
  // (as in a save made before he had his cap)
  beforeAll(() => {
    efims(g)[0]!.model!.wear = undefined
    return reload(g)
  }, 60_000)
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
    }, 60_000)
    it('is gone, though the save has him', () => {
      expect(done(g)).toEqual([])
      expect(efims(g)).toEqual([])
    })
  })
})
