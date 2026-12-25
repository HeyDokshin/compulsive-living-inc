/** The shovels and path kits on a whole island: what a save keeps of them, and what goes in a hole. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { HeadlessGame } from '../../../src/engine/headless/HeadlessGame'
import { cellContext } from '../../../src/engine/interact/cellContext'
import { orQuiet } from '../../../src/engine/headless/quiet'
import { ISLAND_SLOT } from '../../../src/engine/session/oneIsland'
import { action, carried, clock, headlessIsland, hold, lawnOf, playerOf, reload, service, topOf } from '../../helpers/headlessIsland'

beforeEach(() => clock(2026, 5, 1))
afterEach(() => void vi.useRealTimers())

const KIT = 'landscaping:stone'

/** Take the cell down as far as the shovel goes, from the cell itself; where one stands then. */
function toTheGround(g: HeadlessGame, x: number, z: number): number {
  const ground = service(g, 'landscaping:ground')
  for (let i = 0; i < 6; i++) ground.work(topOf(g, x, z, null, [x, z - 1]), 'lower')
  return g.world.surfaceY(x, z)
}

describe('land put on and taken off', () => {
  /** A lawn on the ground with a cell of it raised by two steps (from a step beside it). */
  async function raised() {
    const g = await headlessIsland()
    const lawn = lawnOf(g)
    const [x, z] = [lawn.x + 2, lawn.z + 2]
    const ground = service(g, 'landscaping:ground')
    expect(ground.work(topOf(g, x, z), 'raise')).toBe(true)
    expect(ground.work(topOf(g, x - 1, z), 'raise')).toBe(true)
    expect(ground.work(topOf(g, x, z), 'raise')).toBe(true)
    expect(g.world.surfaceY(x, z)).toBe(lawn.y + 2 * g.world.tier)
    return { g, x, z, was: lawn.y }
  }

  it('comes down to the ground it was put on, also after a save and a load', async () => {
    const { g, x, z, was } = await raised()
    await reload(g)
    await reload(g) // (and what was loaded is saved again)
    expect(toTheGround(g, x, z)).toBe(was)
  }, 60_000)

  it('goes no higher after a load than before it', async () => {
    const g = await headlessIsland()
    const lawn = lawnOf(g)
    const [x, z] = [lawn.x + 2, lawn.z + 2]
    ;(g.config.get('landscaping') as { maxUp: number }).maxUp = 2
    const ground = service(g, 'landscaping:ground')
    ground.work(topOf(g, x, z), 'raise')
    ground.work(topOf(g, x - 1, z), 'raise')
    expect(ground.job(topOf(g, x, z), 'raise')).toBe('high')
    await reload(g)
    ;(g.config.get('landscaping') as { maxUp: number }).maxUp = 2
    expect(service(g, 'landscaping:ground').job(topOf(g, x, z), 'raise')).toBe('high')
  }, 60_000)

  it('also comes down on an island saved before the heights were kept', async () => {
    const { g, x, z, was } = await raised()
    await g.sessions.save()
    const save = (await g.sessions.storage.read(ISLAND_SLOT))!
    const { data } = save.plugins.landscaping as { data: Record<string, unknown> }
    delete data.shaped
    save.plugins.landscaping = { version: 3, data }
    await g.sessions.storage.write(save)
    await g.sessions.load()
    await reload(g) // (saved by today's game: what was worked out of the old save goes with it)
    expect(toTheGround(g, x, z)).toBe(was)
  }, 60_000)

  /** Land that stands four blocks over the ground of its own accord: a mod's plateau, a terrace of an island from before 0.16. */
  async function plateau() {
    const g = await headlessIsland()
    const lawn = lawnOf(g)
    const top = lawn.y + 4
    for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) for (let y = lawn.y; y < top; y++) g.world.setBlock(lawn.x + i, y, lawn.z + j, 'core:grass')
    return { g, x: lawn.x + 2, z: lawn.z + 2, top }
  }

  it('natural land higher than a step is dug no deeper after a load than a step', async () => {
    const { g, x, z, top } = await plateau()
    await reload(g)
    expect(toTheGround(g, x, z)).toBe(top - g.world.tier)
    await reload(g)
    expect(toTheGround(g, x, z)).toBe(top - g.world.tier)
    expect(toTheGround(g, x + 1, z)).toBe(top - g.world.tier)
  }, 60_000)

  it('the terraces of an island from before 0.16 are natural land too', async () => {
    const { g, x, z, top } = await plateau()
    await g.sessions.save()
    const save = (await g.sessions.storage.read(ISLAND_SLOT))!
    save.format = 1
    const config = save.world.config as Record<string, unknown>
    for (const k of ['ground', 'sea', 'tier']) delete config[k]
    save.plugins.landscaping = { version: 1, data: [] }
    await g.sessions.storage.write(save)
    await g.sessions.load()
    expect(g.world.sea).toBeLessThan(g.world.ground)
    expect(toTheGround(g, x, z)).toBe(top - g.world.tier)
    await reload(g)
    expect(toTheGround(g, x + 1, z)).toBe(top - g.world.tier)
  }, 60_000)

  it('a hole dug when the island was saved does not make the ground there lower', async () => {
    const g = await headlessIsland()
    const lawn = lawnOf(g)
    const [x, z] = [lawn.x + 2, lawn.z + 2]
    action(g, 'landscaping:hole').run(topOf(g, x, z))
    await reload(g)
    service(g, 'tools:holes').fill(x, z)
    ;(g.config.get('landscaping') as { maxUp: number }).maxUp = 2
    const ground = service(g, 'landscaping:ground')
    expect(ground.job(topOf(g, x, z), 'raise')).toEqual({ op: 'raise', step: 2 })
  }, 60_000)
})

describe('a path kit and a hole', () => {
  it('is not laid at the bottom of a hole, where filling the hole would bury it', async () => {
    const g = await headlessIsland()
    const lawn = lawnOf(g)
    // (raised land has soil under its grass, as sand has sand)
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 4; j++) service(g, 'landscaping:ground').work(topOf(g, lawn.x + i, lawn.z + j, null, [lawn.x - 1, lawn.z]), 'raise')
    const [x, z] = [lawn.x + 1, lawn.z + 1]
    const beside = [x + 1, z] as const
    hold(g, KIT)
    expect(action(g, 'landscaping:pave').when!(topOf(g, x, z, KIT, beside))).toBe(true)
    action(g, 'landscaping:hole').run(topOf(g, x, z, null, beside))
    expect(service(g, 'tools:holes').at(x, z)).toBeDefined()
    expect(action(g, 'landscaping:pave').when!(topOf(g, x, z, KIT, beside))).toBe(false)
    service(g, 'tools:holes').fill(x, z)
    const at = topOf(g, x, z, KIT, beside)
    expect(action(g, 'landscaping:pave').when!(at)).toBe(true)
    action(g, 'landscaping:pave').run(at)
    expect(carried(g, KIT)).toBe(0)
    expect(g.world.getBlock(x, g.world.surfaceY(x, z) - 1, z)).toBe('landscaping:path_stone')
  }, 60_000)
})

describe('a hole with something dropped into it', () => {
  it.each(['core:shovel', 'landscaping:big_shovel'])(
    'is filled all the same (%s), and the thing lies on top; empty hands pick it up',
    async (shovel) => {
      const g = await headlessIsland()
      const lawn = lawnOf(g)
      const [x, z] = [lawn.x + 2, lawn.z + 2]
      service(g, 'tools:holes').dig(x, lawn.y - 1, z)
      const stone = service(g, 'items:inventory').spawnDrop('core:stone', 1, x + 0.5, lawn.y - 1, z + 0.5)
      const { actor } = topOf(g, x, z)
      hold(g, shovel)
      const at = (held?: null) => ({ ...cellContext(g.world.voxels, g.entities, g.hooks, actor, x, z), ...(held === null ? { held } : {}) })
      expect(at().entities).toEqual([stone])
      expect(g.interactions.find(at(null))?.id).toBe('items:pickup')
      expect(g.interactions.perform({ ...at(), via: 'click' })?.id).toBe('tools:fill_hole')
      expect(g.world.surfaceY(x, z)).toBe(lawn.y)
      expect(stone.transform!.y).toBe(lawn.y)
      expect(g.interactions.find(at())?.id).toBe('items:pickup')
    },
    60_000,
  )
})

describe('paths and planks under a shovel', () => {
  /** A cell of a lawn with this block on top, and what there is to do with it for one standing by. */
  async function onLawn(block: string, snow = 0) {
    const g = await headlessIsland()
    Object.assign(g, { renderer: orQuiet({ snowDepthAt: () => snow }) })
    const lawn = lawnOf(g)
    const [x, z] = [lawn.x + 2, lawn.z + 2]
    g.world.setBlock(x, lawn.y - 1, z, block)
    const cell = () => cellContext(g.world.voxels, g.entities, g.hooks, playerOf(g), x, z)
    topOf(g, x, z) // (the player stands by)
    return {
      g,
      lawn,
      x,
      z,
      offered: () => g.interactions.options(cell()).map((d) => g.interactions.label(d, cell())),
      perform: () => g.interactions.perform(cell()),
    }
  }

  it.each(['core:shovel', 'landscaping:big_shovel'])(
    '%s takes a path up and gives the kit back; the ground is worked by the next action',
    async (shovel) => {
      const { g, x, z, lawn, offered, perform } = await onLawn('landscaping:path_stone')
      hold(g, shovel)
      expect(offered()).toEqual(['Снять дорожку'])
      const small = shovel === 'core:shovel'
      if (small) perform()
      else action(g, 'landscaping:unpave').run(topOf(g, x, z, shovel))
      expect(carried(g, KIT)).toBe(1)
      expect(g.world.getBlock(x, lawn.y - 1, z)).toBe('core:grass')
      expect(offered()).toEqual([small ? 'Выкопать ямку' : 'Насыпать'])
    },
    60_000,
  )

  it('on a snowy path the small shovel first clears the snow, then lifts the path: one thing at a time', async () => {
    const { g, offered, perform } = await onLawn('landscaping:path_wood', 0.4)
    hold(g, 'core:shovel')
    expect(offered()).toEqual(['Расчистить снег'])
    perform()
    expect(offered()).toEqual(['Снять дорожку'])
    perform()
    expect(carried(g, 'landscaping:wood')).toBe(1)
  }, 60_000)

  it('what lies on a path is picked up first, with no choice asked', async () => {
    const { g, x, z, lawn, offered } = await onLawn('landscaping:path_stone')
    hold(g, 'core:shovel')
    service(g, 'items:inventory').spawnDrop('core:stone', 1, x + 0.5, lawn.y, z + 0.5)
    expect(offered()).toEqual(['Подобрать: Камешек'])
  }, 60_000)

  it.each([
    ['core:stone', 'Это скала: её не выкопать'],
    ['core:cliff', 'Это скала: её не выкопать'],
    ['core:planks', 'Это часть постройки: её не снять'],
    ['projects:boardwalk', 'Это часть постройки: её не снять'],
  ])(
    '%s stays, and the shovel says why',
    async (block, why) => {
      const { g, x, z, lawn, offered, perform } = await onLawn(block)
      for (const shovel of ['core:shovel', 'landscaping:big_shovel']) {
        hold(g, shovel)
        expect(offered()).toEqual([why])
        perform()
        expect(g.world.getBlock(x, lawn.y - 1, z)).toBe(block)
      }
    },
    60_000,
  )
})
