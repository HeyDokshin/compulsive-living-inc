/** Wild flowers, which the rain breeds, leave room for the player's own to breed. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { clock, having, headlessIsland, lawnOf } from '../helpers/headlessIsland'

beforeEach(() => clock(2026, 5, 1))
afterEach(() => void vi.useRealTimers())

/** A player's bed of two tulips watered every day for 30 days, begun after 30 days on the island: how many it has bred. */
async function bred(withoutWild: boolean): Promise<number> {
  const g = await headlessIsland(20240)
  const day = (d: number) => (vi.setSystemTime(new Date(2026, 5, 1 + d, 12)), g.tick(3))
  for (let d = 1; d <= 30; d++) day(d)
  if (withoutWild) for (const e of having(g, 'flower')) g.entities.despawn(e)
  const lawn = lawnOf(g, 5)
  const species = g.registries.get('garden:species' as never).all()[0] as unknown as { id: string; base: string[] }
  for (const dx of [0, 1])
    g.entities.spawn({
      transform: { x: lawn.x + 2 + dx + 0.5, y: lawn.y, z: lawn.z + 2.5, rotY: 0 },
      flower: { species: species.id, color: species.base[0]!, watered: -1, tended: -1, planted: g.time.now().dayIndex, wild: false },
    })
  for (let d = 31; d <= 60; d++) {
    for (const e of having(g, 'flower')) if (!e.flower!.wild) e.flower!.tended = e.flower!.watered = g.time.now().dayIndex
    day(d)
  }
  return having(g, 'flower').filter((e) => !e.flower!.wild).length - 2
}

it('control: with no wild flowers about, a watered bed breeds', async () => {
  expect(await bred(true)).toBeGreaterThan(0)
}, 60_000)

it('a watered bed breeds on an island a month old', async () => {
  expect(await bred(false)).toBeGreaterThan(0)
}, 60_000)
