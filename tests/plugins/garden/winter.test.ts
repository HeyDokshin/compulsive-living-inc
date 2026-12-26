/** Flowers nobody planted are over while snow lies and come back after it; those the player planted stay. */
import { expect, it } from 'vitest'
import { allWith, kept, reopen, wholeIsland, type Whole } from '../../helpers/wholeIsland'

const cover = (g: Whole, snow: number) => g.events.emit('seasons:cover', { snow, ice: 0, litter: 0 })
const wild = (g: Whole) => allWith(g, 'flower').filter((e) => e.flower!.wild)
const places = (g: Whole) =>
  wild(g)
    .map((e) => `${e.flower!.color} ${e.transform.x},${e.transform.y},${e.transform.z}`)
    .sort()

it('wild flowers are over under snow, through a save, and stand where they stood in spring; planted ones stay', async () => {
  const g = await wholeIsland(7)
  cover(g, 0)
  const spring = places(g)
  expect(spring.length).toBeGreaterThan(5)
  const like = wild(g)[0]!
  g.entities.spawn({ transform: { x: 40.5, y: 9, z: 40.5, rotY: 0 }, flower: { ...like.flower!, wild: false } })

  cover(g, 0.8)
  expect(wild(g)).toHaveLength(0)
  expect(allWith(g, 'flower')).toHaveLength(1)

  await reopen(g)
  cover(g, 0.7)
  expect(allWith(g, 'flower')).toHaveLength(1)
  expect(kept<{ over: unknown[] }>(g, 'garden').over).toHaveLength(spring.length)

  // a dusting is not enough to wake them, bare ground is
  cover(g, 0.05)
  expect(wild(g)).toHaveLength(0)
  cover(g, 0)
  expect(places(g)).toEqual(spring)
  expect(kept<{ over: unknown[] }>(g, 'garden').over).toHaveLength(0)
}, 60_000)

it('a wild flower waits under what stands in its place by spring, through a save, and comes up when it is gone', async () => {
  const g = await wholeIsland(7)
  cover(g, 0)
  const { transform: at, flower } = wild(g)[0]!
  const before = wild(g).length
  cover(g, 0.8)
  const { species, color } = flower!
  g.entities.spawn({ transform: { ...at }, item: { id: 'core:stone', count: 1 } } as never)
  cover(g, 0)
  expect(wild(g)).toHaveLength(before - 1)
  await reopen(g)
  cover(g, 0)
  expect(wild(g)).toHaveLength(before - 1)
  expect(kept<{ over: unknown[] }>(g, 'garden').over).toMatchObject([{ species, color }])

  const here = (e: { transform: { x: number; z: number } }) => Math.floor(e.transform.x) === Math.floor(at.x) && Math.floor(e.transform.z) === Math.floor(at.z)
  for (const e of allWith(g, 'item').filter(here)) g.entities.despawn(e)
  cover(g, 0)
  expect(wild(g)).toHaveLength(before)
  expect(kept<{ over: unknown[] }>(g, 'garden').over).toHaveLength(0)
}, 60_000)

it('on an island from before, what the rain bred of wild flowers goes under the snow with them', async () => {
  const g = await wholeIsland(7)
  cover(g, 0)
  // (with nothing in the cell beside it)
  const parent = wild(g).find(
    (e) => !allWith(g, 'transform').some((o) => Math.abs(o.transform.x - e.transform.x - 1) < 1 && Math.abs(o.transform.z - e.transform.z) < 1),
  )!
  const own = { ...parent.flower!, wild: false }
  g.entities.spawn({ transform: { ...parent.transform, x: parent.transform.x + 1 }, flower: { ...own } })
  g.entities.spawn({ transform: { x: 40.5, y: 9, z: 40.5, rotY: 0 }, flower: { ...own } })
  await reopen(g, (file) => {
    Object.assign(file.plugins.garden!, { version: 1, data: { seeded: true } })
  })
  cover(g, 0.8)
  expect(allWith(g, 'flower').map((e) => e.transform.x)).toEqual([40.5])
}, 60_000)
