/** On a cape as narrow as itself the lighthouse stands so that its door can still be walked to. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { clock, having, headlessIsland } from '../../helpers/headlessIsland'

beforeEach(() => clock(2026, 5, 1))
afterEach(() => void vi.useRealTimers())

it.each([13, 45, 56])(
  'island %i',
  async (seed) => {
    const g = await headlessIsland(seed)
    const [tower] = having(g, 'lighthouse')
    const { x, z } = tower!.transform!
    const mid = g.world.island.sizeX / 2
    const from = g.placement.find({ x: mid, z: mid }, { anywhere: true })!
    expect(g.walk.path(from, { to: { x: Math.floor(x), z: Math.floor(z + tower!.blocker!.d! / 2 + 0.01) }, links: true })).not.toBeNull()
  },
  60_000,
)

it.each([5001, 5017])(
  'does not cut the point of its cape off (island %i)',
  async (seed) => {
    const g = await headlessIsland(seed)
    const [tower] = having(g, 'lighthouse')
    const { x: tx, z: tz } = tower!.transform!
    const mid = g.world.island.sizeX / 2
    const from = g.placement.find({ x: mid, z: mid }, { anywhere: true })!
    // everywhere one can stand round the walls, and on past them, is walked to from the village
    const cut: string[] = []
    for (let z = Math.floor(tz) - 6; z <= tz + 6; z++)
      for (let x = Math.floor(tx) - 6; x <= tx + 6; x++)
        if (g.walk.stand(x, z) === from.y && !g.walk.path(from, { to: { x, z }, links: true })) cut.push(`${x},${z}`)
    expect(cut.length, cut.join(' ')).toBeLessThanOrEqual(5)
  },
  60_000,
)

it('has no tree before its door (island 9009)', async () => {
  const g = await headlessIsland(9009)
  const [tower] = having(g, 'lighthouse')
  const { x, z } = tower!.transform!
  const front = z + tower!.blocker!.d! / 2
  const before = having(g, 'tree').filter(({ transform: t }) => Math.abs(t!.x - x) < 1.6 && t!.z > front && t!.z < front + 3)
  expect(before.map((e) => `${e.name} ${e.transform!.x},${e.transform!.z}`)).toEqual([])
}, 60_000)
