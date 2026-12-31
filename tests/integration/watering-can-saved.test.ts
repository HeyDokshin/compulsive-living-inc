/** A neighbour saved in the middle of watering: the save has what they carry, and they go on with the can. */
import { afterEach, expect, it, vi } from 'vitest'
import { ISLAND_SLOT } from '../../src/engine/session/oneIsland'
import type { Entity } from '../../src/sdk'
import { clock, having, headlessIsland } from '../helpers/headlessIsland'

afterEach(() => void vi.useRealTimers())

it('the can in the hand of one who waters does not get into the save', async () => {
  clock(2026, 5, 1)
  const g = await headlessIsland()
  g.hooks.tap('villagers:activity' as never, (() => 'garden') as never)
  g.tick(5)
  const all = having(g, 'villager')
  for (const e of all) e.inventory = { slots: [e.inventory!.slots[0]!, { id: 'core:apple', count: 1 }], equipped: 1 }
  // a dry flower a few steps from each
  const [flower] = having(g, 'flower')
  for (const { transform: t } of all) g.entities.spawn({ flower: { ...flower!.flower!, watered: undefined }, transform: { ...t!, x: t!.x + 2 } } as never)
  let who: Entity | undefined
  for (let i = 0; i < 3000 && !who; i++) {
    g.tick()
    who = all.find((e) => e.biped!.action?.name === 'water')
  }
  expect(who, 'nobody watered anything').toBeDefined()
  expect(who!.inventory!.equipped).toBe(0)

  expect(await g.sessions.save()).not.toBeNull()
  const save = (await g.sessions.storage.read(ISLAND_SLOT))!
  const written = save.entities.map((e) => e.components as unknown as Entity).find((e) => e.villager?.id === who!.villager!.id)!
  expect(written.inventory!.equipped).toBe(1)
  // and nothing is seen of it: the can is in hand again before the next frame
  who!.biped!.action = { name: 'water', t: 0.1 }
  g.tick()
  expect(who!.inventory!.equipped).toBe(0)
}, 60_000)
