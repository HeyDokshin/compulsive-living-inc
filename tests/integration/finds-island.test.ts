/** Balloons and bottles on a whole island: what is in the air or on the shore when a day or a save comes. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { HeadlessGame } from '../../src/engine/headless/HeadlessGame'
import { ISLAND_SLOT } from '../../src/engine/session/oneIsland'
import { action, clock, having, headlessIsland, playerOf, reload, service } from '../helpers/headlessIsland'

beforeEach(() => clock(2026, 5, 1))
afterEach(() => void vi.useRealTimers())

describe('a pebble in the air when the island is saved', () => {
  const pebbles = (g: HeadlessGame) => g.entities.world.entities.filter((e) => e.name === 'Камешек')
  async function shot() {
    const g = await headlessIsland()
    service(g, 'balloons:service').spawn()
    const balloon = having(g, 'balloon')[0]!.transform!
    const actor = playerOf(g)
    Object.assign(actor.transform!, { x: balloon.x + 8, z: balloon.z })
    action(g, 'balloons:shoot').run({ actor, x: 0, y: 0, z: 0, entities: [] } as never)
    g.tick(3)
    expect(pebbles(g)).toHaveLength(1)
    return g
  }

  it('is gone after a load', async () => {
    const g = await shot()
    await reload(g)
    expect(pebbles(g)).toHaveLength(0)
  }, 60_000)

  it('is gone too when an older version left it hanging in the save', async () => {
    const g = await shot()
    await g.sessions.save()
    const save = (await g.sessions.storage.read(ISLAND_SLOT))!
    for (const e of save.entities) delete e.components.pebble
    // (something else that is a small box: a thing on the ground without a picture)
    const box = { shape: 'box', size: [0.3, 0.3, 0.3], color: '#b8b0a2', anchor: 'bottom' }
    save.entities.push({ components: { name: 'коробочка', transform: { x: 40, y: 9, z: 40, rotY: 0 }, model: box } })
    await g.sessions.storage.write(save)
    await g.sessions.load()
    expect(pebbles(g)).toHaveLength(0)
    expect(g.entities.world.entities.filter((e) => e.name === 'коробочка')).toHaveLength(1)
  }, 60_000)
})

it('the last bottle, left for a day, is off the shore the next morning and waits on the phone', async () => {
  const g = await headlessIsland()
  const bottles = service(g, 'bottles:service')
  const pool = g.registries.get('bottles:recipes').all() as unknown as Array<{ recipeId: string }>
  for (const e of pool.slice(0, -1)) service(g, 'crafting:book').learn(e.recipeId)
  expect(bottles.washUp()?.recipeId).toBe(pool.at(-1)!.recipeId)
  expect(having(g, 'recipeBottle')).toHaveLength(1)
  const told = bottles.version.value
  g.days(1)
  expect(bottles.washUp()).toBeNull()
  expect(bottles.recoverable()).toHaveLength(1)
  expect(having(g, 'recipeBottle')).toHaveLength(0)
  expect(bottles.version.value).toBeGreaterThan(told)
}, 60_000)
