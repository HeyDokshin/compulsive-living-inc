/** Тоша behind her counter does with nothing to do what the shop's config says she likes. */
import { afterAll, expect, it, vi } from 'vitest'
import shop from '../../../src/plugins/shop'
import type { Habits } from '../../../src/shared/idle'
import { nothing } from '../../helpers/fakeApi'
import { EVEN, sunlit } from '../../helpers/sunlit'

afterAll(() => void vi.unstubAllGlobals())

it('is put there with her own habits', () => {
  // (the price tags on the shelves are drawn in the page's font)
  vi.stubGlobal('getComputedStyle', () => ({ fontFamily: '' }))
  const { g, systems } = sunlit(12, EVEN)
  const interiors = { current: 'shop:room', area: () => ({ x: 0, z: 0, w: 16, d: 16 }), roomAt: () => null }
  Object.assign(g.api, { interiors: new Proxy(interiors, { get: (t, k) => (k in t ? t[k as never] : nothing) }) })
  Object.assign(g.api.world as object, { setBlock: () => true, blockerAt: () => undefined, pickThrough: () => () => {} })
  const told: (Habits | null)[] = []
  g.services['characters:pose'] = { habits: (_: object, habits: Habits | null) => void told.push(habits), placed: () => {} }
  g.load(shop as never)
  g.events.emit('interior:changed', { id: 'shop:room' })
  systems.shopRoom!({ dt: 0.016 })
  expect(told).toHaveLength(1)
  // (an apron to dust and shelves to look over)
  expect(told[0]!.moves!.brush).toBeGreaterThan(1)
  expect(told[0]!.moves!.peer).toBeGreaterThan(1)
})
