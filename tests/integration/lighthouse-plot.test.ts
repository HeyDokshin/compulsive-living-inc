/** Whoever stands at the walls of the lighthouse, it is as big after a load as before it. */
import { afterEach, expect, it, vi } from 'vitest'
import { clock, having, headlessIsland, playerOf, reload } from '../helpers/headlessIsland'

afterEach(() => void vi.useRealTimers())

it.each([1, 5, 42])(
  'the lighthouse of island %i is as big after a load as before it',
  async (seed) => {
    clock(2026, 5, 1)
    const g = await headlessIsland(seed)
    const tower = () => having(g, 'lighthouse')[0]!
    const { w, d } = tower().blocker!
    for (const [sx, sz] of [
      [1, 1],
      [-1, -1],
      [1, -1],
      [-1, 1],
    ] as const) {
      // walked up to the corner as the player walks
      const t = tower().transform!
      const walker = g.walk.walker({ radius: 0.3, step: 0.6, drop: 1.1 })
      const body = { x: t.x + sx * (w! / 2 + 1), y: t.y, z: t.z + sz * (d! / 2 + 1) }
      for (let i = 0; i < 100; i++) walker.move(body, -sx * 0.03, -sz * 0.03)
      Object.assign(playerOf(g).transform!, body)
      await reload(g)
      expect(tower().blocker, `from the corner ${sx},${sz}`).toMatchObject({ w, d })
    }
  },
  60_000,
)
