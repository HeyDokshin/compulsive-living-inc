/** What lives on a new island by its zones, in the whole game — and that an island from before there were zones is left as it was. */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { Config as Stones } from '../../src/plugins/boulders/config'
import { stonesOf } from '../../src/plugins/boulders/places'
import { piecesOf } from '../../src/plugins/meadow/places'
import { service } from '../helpers/headlessIsland'
import { allWith, player, reopen, wholeIsland, type Whole } from '../helpers/wholeIsland'

beforeAll(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 7, 10, 12))
})
afterAll(() => void vi.useRealTimers())

const stoneConfig = Stones.parse({})
const run = (g: Whole, seconds: number) => {
  for (let i = 0; i < seconds * 60; i++) g.tick(1 / 60)
}
const zones = (g: Whole) => service(g, 'terrain:zones')

/** Seeds with an old tree among their landmarks. */
describe.each([7, 8])('the island of seed %i', (seed) => {
  it('has all that grows and lies there on the ground, and its old tree alone in the clearing', async () => {
    const g = await wholeIsland(seed)
    run(g, 0.5)
    const logs = allWith(g, 'log')
    expect(logs.length).toBeGreaterThan(5)
    for (const e of logs) {
      const { w = 1, d = 1 } = e.blocker!
      const { x, y, z } = e.transform
      // both of its cells are of one height, and it lies on them, sunk a little
      const [ex, ez] = w > d ? [0.5, 0] : [0, 0.5]
      for (const s of [-1, 1]) {
        const top = g.world.surfaceY(Math.floor(x + ex * s), Math.floor(z + ez * s))
        expect(top - y).toBeGreaterThanOrEqual(0)
        expect(top - y).toBeLessThan(0.1)
      }
    }
    const trees = allWith(g, 'tree')
    for (const e of trees) expect(g.world.surfaceY(Math.floor(e.transform.x), Math.floor(e.transform.z))).toBe(e.transform.y)
    const old = trees.filter((e) => (e.tree as { old?: boolean }).old)
    expect(old).toHaveLength(1)
    const l = zones(g)
      .landmarks()
      .find((m) => m.kind === 'old_tree')!
    // no house was put in its clearing
    for (const e of allWith(g, 'blocker')) {
      if (e === old[0] || g.interiors.roomAt(e.transform.x, e.transform.z)) continue
      const { w = 1, d = 1 } = e.blocker!
      if (w > 2 && d > 2) expect(Math.hypot(e.transform.x - l.x, e.transform.z - l.z), e.name).toBeGreaterThan(l.r * 0.9)
    }
  }, 60_000)

  it('is not cut off by its groves and stones: one walks from the start to every door', async () => {
    const g = await wholeIsland(seed)
    run(g, 5)
    const start = player(g).transform
    const { sizeX } = g.world.island
    const seen = new Set([Math.floor(start.x) + Math.floor(start.z) * sizeX])
    for (const i of seen) {
      const [x, z] = [i % sizeX, Math.floor(i / sizeX)]
      for (const [dx, dz] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const [nx, nz] = [x + dx, z + dz]
        const [y, ny] = [g.world.surfaceY(x, z), g.world.surfaceY(nx, nz)]
        if (seen.has(nx + nz * sizeX) || Math.abs(y - ny) > 1 || g.world.isLiquid(nx, ny, nz)) continue
        if (g.blockers.at(nx, nz) || g.hooks.run('movement:blocked', false, { x: nx, y: ny, z: nz })) continue
        seen.add(nx + nz * sizeX)
      }
    }
    for (const part of ['home', 'shopStall', 'office', 'villagerHome']) {
      const doors = allWith(g, part)
      expect(doors.length, part).toBeGreaterThan(0)
      for (const e of doors) {
        const z1 = Math.floor(e.transform.z + (e.blocker!.d ?? 1) / 2 + 0.01)
        expect(seen.has(Math.floor(e.transform.x) + z1 * sizeX), `${part}: ${e.name}`).toBe(true)
      }
    }
  }, 60_000)
})

it('on an island from before there were zones neither the meadow nor the stones are told of any place, and its trees stay', async () => {
  const g = await wholeIsland(8)
  run(g, 0.5)
  const { sizeX, sizeZ } = g.world.island
  const places = () => ({
    meadow: piecesOf(sizeX, sizeZ, zones(g).zoneAt),
    stones: stonesOf(sizeX, sizeZ, zones(g), { at: () => false, more: 1 }, stoneConfig.places, stoneConfig.about),
  })
  const now = places()
  expect(now.meadow!.kinds.length).toBeGreaterThan(5)
  expect(now.stones).toBeDefined()
  const trees = allWith(g, 'tree').length
  await reopen(g, (file) => void Object.assign(file.plugins.terrain!.data as object, { zones: '', landmarks: [] }))
  run(g, 0.5)
  expect(places()).toEqual({ meadow: null, stones: undefined })
  expect(allWith(g, 'tree')).toHaveLength(trees)
}, 60_000)
