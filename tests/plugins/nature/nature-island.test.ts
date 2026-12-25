/** Trees on a whole island: what falls from them falls by the island's own chance. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { action, clock, having, headlessIsland, playerOf } from '../../helpers/headlessIsland'

beforeEach(() => clock(2026, 5, 1))
afterEach(() => void vi.useRealTimers())

it('fruit shaken off the same trees of the same island lies in the same cells', async () => {
  const shaken = async () => {
    const g = await headlessIsland(11)
    const before = new Set(having(g, 'item'))
    for (const target of having(g, 'tree')
      .filter((e) => e.tree!.stage === 2)
      .slice(0, 25))
      action(g, 'nature:shake').run({ actor: playerOf(g), target, held: null, entities: [target] } as never)
    return having(g, 'item')
      .filter((e) => !before.has(e))
      .map((e) => `${e.item!.id} at ${e.transform!.x}, ${e.transform!.z}`)
  }
  const first = await shaken()
  expect(first.length).toBeGreaterThan(3)
  expect(await shaken()).toEqual(first)
}, 60_000)
