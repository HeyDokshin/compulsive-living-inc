/** Neighbours water wild flowers too; what those breed stays nobody's and leaves room for the player's own bed. */
import { afterEach, expect, it, vi } from 'vitest'
import { clock, having, headlessIsland, lawnOf } from '../helpers/headlessIsland'
import type { HeadlessGame } from '../../src/engine/headless/HeadlessGame'
afterEach(() => void vi.useRealTimers())

/** A day with the game open for half a minute at four of its hours (`seen`), or only looked into at noon. */
const day = (g: HeadlessGame, d: number, seen: boolean) => {
  for (const h of seen ? [9, 11, 15, 17] : [12]) {
    vi.setSystemTime(new Date(2026, 5, 1 + d, h))
    g.tick(0.05)
    if (seen) for (let i = 0; i < 300; i++) g.tick(0.1)
  }
}
const planted = (g: HeadlessGame) => having(g, 'flower').filter((e) => !e.flower!.wild)

it.each([false, true])(
  'the player has planted nothing for a month, then a bed of two: it breeds (neighbours about: %s)',
  async (seen) => {
    clock(2026, 5, 1)
    const g = await headlessIsland(20240)
    for (let d = 1; d <= 30; d++) day(g, d, seen)
    const nobodys = planted(g).length
    const lawn = lawnOf(g, 5)
    const s = g.registries.get('garden:species' as never).all()[0] as unknown as { id: string; base: string[] }
    for (const dx of [0, 1])
      g.entities.spawn({
        transform: { x: lawn.x + 2.5 + dx, y: lawn.y, z: lawn.z + 2.5, rotY: 0 },
        flower: { species: s.id, color: s.base[0]!, watered: -1, tended: -1, planted: g.time.now().dayIndex, wild: false },
      })
    const bed = () => planted(g).filter((e) => Math.hypot(e.transform!.x - lawn.x - 3, e.transform!.z - lawn.z - 2.5) < 6)
    const before = bed().length
    for (let d = 31; d <= 60; d++) {
      for (const e of bed()) e.flower!.tended = e.flower!.watered = g.time.now().dayIndex
      day(g, d, false)
    }
    expect({ nobodys, bred: bed().length > before }).toEqual({ nobodys: 0, bred: true })
  },
  200_000,
)
