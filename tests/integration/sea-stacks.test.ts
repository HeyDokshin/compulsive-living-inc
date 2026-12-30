/** Dig spots and weeds come up on sea stacks (land without a zone), where nobody can go; sticks already keep off them. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { clock, having, headlessIsland, service } from '../helpers/headlessIsland'

beforeEach(() => clock(2026, 5, 1))
afterEach(() => void vi.useRealTimers())

it.each(['digSpot', 'weed'])(
  'no %s on a rock in the sea',
  async (kind) => {
    const g = await headlessIsland(10)
    const zones = service(g, 'terrain:zones')
    const out = new Set<string>()
    for (let d = 1; d <= 370; d++) {
      vi.setSystemTime(new Date(2026, 5, 1 + d, 12))
      g.tick(3)
      for (const e of having(g, kind)) {
        const { x, z } = e.transform!
        if (!zones.zoneAt(x, z)) out.add(`${Math.floor(x)},${Math.floor(z)}`)
      }
    }
    expect([...out]).toEqual([])
  },
  120_000,
)
