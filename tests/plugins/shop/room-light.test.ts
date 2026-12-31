/** The shop's lamplight comes on with the sunset outside, whenever the weather says it is. */
import { Mesh, type MeshBasicMaterial } from 'three'
import { expect, it, vi } from 'vitest'
import type { Habits } from '../../../src/shared/idle'
import rooms from '../../../src/plugins/rooms'
import shop from '../../../src/plugins/shop'
import { nothing } from '../../helpers/fakeApi'
import { EVEN, ISLAND, sunlit, WINTER, type Sun } from '../../helpers/sunlit'

/** The light in the shop at an hour: painted on its floor (0: none), how bright a lantern on the wall is, and the habits Tosha was put there with. */
function light(hour: number, sun: Sun) {
  const { g, systems, drawn, lamps } = sunlit(hour, sun)
  const interiors = { current: null as string | null, area: () => ({ x: 0, z: 0, w: 16, d: 16 }), roomAt: () => null, outdoors: true }
  Object.assign(g.api, { interiors: new Proxy(interiors, { get: (t, k) => (k in t ? t[k as never] : nothing) }) })
  Object.assign(g.api.world as object, { setBlock: () => true, blockerAt: () => undefined, pickThrough: () => () => {} })
  g.load(rooms as never)
  const { define } = g.api.config as { define(schema: never): object }
  const asked: Record<string, unknown> = {}
  Object.assign(g.api.config as object, {
    define: (schema: never) => new Proxy(define(schema), { get: (t, k) => (asked[k as string] = t[k as never]) }),
  })
  g.load(shop as never)
  g.registry('rooms:dressing').register(
    { id: 't:lantern', set: 'shop:room', level: 1, wall: 'north', at: [[3, 2, 0]], model: 't:lantern', lamp: true, stays: true } as never,
    'test',
  )
  interiors.current = 'shop:room'
  g.events.emit('interior:changed', { id: 'shop:room' })
  systems.shopRoom!({ dt: 0.016 })
  systems.interiors!({ dt: 0.016 })
  const pools = drawn.filter((o): o is Mesh<never, MeshBasicMaterial> => o instanceof Mesh && o.renderOrder === 3)
  expect(pools).not.toEqual([])
  const pool = pools.at(-1)!
  return { floor: pool.visible ? pool.material.color.r : 0, lantern: lamps.at(-1)!, habits: asked.keeperHabits as Habits }
}

it('by the sun, not by the clock', () => {
  // (the price tags on the shelves are drawn in the page's font)
  vi.stubGlobal('getComputedStyle', () => ({ fontFamily: '' }))
  const noon = light(12, EVEN)
  const midnight = light(0, EVEN)
  expect(noon.floor).toBe(0)
  // (with an apron on she does not scratch her side)
  expect(noon.habits.moves!.scratch).toBe(0)
  expect(midnight.floor).toBeGreaterThan(0)
  expect(midnight.lantern).toBeGreaterThan(noon.lantern)
  expect(light(17, WINTER).floor).toBeGreaterThan(0)
  expect(light(18.5, ISLAND).floor).toBe(0)
  // the darkest hour is the middle of the night: 0:15 with the sun up at 8:30 and down at 16
  expect(light(0.25, WINTER).lantern).toBeCloseTo(midnight.lantern, 5)
})
