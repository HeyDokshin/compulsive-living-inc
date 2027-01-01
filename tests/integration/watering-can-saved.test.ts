/** A neighbour saved in the middle of watering: the save has what they carry, and they go on with the can. */
import { afterEach, expect, it, vi } from 'vitest'
import { ISLAND_SLOT } from '../../src/engine/session/oneIsland'
import type { SaveData } from '../../src/engine/save/format'
import type { Entity } from '../../src/sdk'
import { clock, having, headlessIsland } from '../helpers/headlessIsland'

afterEach(() => void vi.useRealTimers())

/** An island, and one of its neighbours who has just begun to water; they carried an apple. */
async function watering() {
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
  return { g, who: who! }
}
/** What is in their hand in this save. */
const inHand = (save: SaveData, who: Entity) =>
  save.entities.map((e) => e.components as unknown as Entity).find((e) => e.villager?.id === who.villager!.id)!.inventory!.equipped

it('the can in the hand of one who waters does not get into the save, and is in hand again before a frame is drawn', async () => {
  const { g, who } = await watering()
  expect(await g.sessions.save()).not.toBeNull()
  expect(inHand((await g.sessions.storage.read(ISLAND_SLOT))!, who)).toBe(1)
  // (no tick since: a frame is drawn between two of them)
  expect(who.inventory!.equipped).toBe(0)
  // so soon that the island saved twice running has what they carry in both
  for (let i = 0; i < 2; i++) expect(inHand(JSON.parse(g.sessions.exportPlayed()) as SaveData, who)).toBe(1)
  await Promise.resolve()
  expect(who.inventory!.equipped).toBe(0)
  // the watering over, they have what they carried
  who.biped!.action = null
  g.tick()
  expect(who.inventory!.equipped).toBe(1)
}, 60_000)

it('the plugin gone in the middle of it, during a save or not, they are left with what they carried', async () => {
  for (const saved of [false, true]) {
    const { g, who } = await watering()
    if (saved) g.sessions.saves.snapshot()
    g.plugins.unload(['villagers'])
    await Promise.resolve()
    expect(who.inventory!.equipped, saved ? 'just saved' : 'not saved').toBe(1)
  }
}, 60_000)
