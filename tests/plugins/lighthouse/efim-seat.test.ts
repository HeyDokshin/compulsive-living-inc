/** Efim in the bow of the boat: on its seat as the hero is on the first day, not in the boards. */
import { afterEach, expect, it, vi } from 'vitest'
import { Config } from '../../../src/plugins/lighthouse/config'
import { EFIM_LOOK } from '../../../src/plugins/lighthouse/efim'
import { Config as Onboarding } from '../../../src/plugins/onboarding/config'
import { cast } from '../../helpers/cast'

afterEach(() => vi.unstubAllGlobals())

it('sits as deep in it as the hero does', async () => {
  const [hero, efim] = (await cast(['player:boy', EFIM_LOOK.ref])).map((a) => {
    a.anim.loop('seated')
    a.play(1.5)
    return Math.min(...a.points((bone) => bone === 'spine').map((p) => p.y))
  }) as [number, number]
  const deep = Onboarding.parse({}).hips.player - hero
  expect(deep).toBeGreaterThan(0)
  expect(Math.abs(Config.parse({}).night.boat.hips - efim * EFIM_LOOK.scale - deep)).toBeLessThan(0.04)
}, 60_000)
