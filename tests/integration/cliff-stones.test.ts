/** The stones under the cliffs on a real island: on the ground as it is drawn, in nobody's way, and not out of what the player builds. */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { PluginApi } from '@sdk'
import type { Entity } from '../../src/engine/types'
import { Config } from '../../src/plugins/boulders/config'
import { emptyGround, readGround, readPlaces } from '../../src/plugins/boulders/ground'
import { placeBoulders } from '../../src/plugins/boulders/place'
import { LOOSE } from '../../src/plugins/boulders/places'
import { PER_CELL, type RockSite } from '../../src/plugins/boulders/sites'
import { drawnLand } from '../helpers/drawnLand'
import { service, topOf } from '../helpers/headlessIsland'
import { allWith, go, HOME, lawn, player, reopen, wholeIsland, type Whole } from '../helpers/wholeIsland'
import { layOf } from '../plugins/boulders/islands'

beforeAll(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 5, 1, 12))
})
afterAll(() => {
  vi.useRealTimers()
})

/** The island's columns and stones as the plugin sees them now. */
function stones(g: Whole) {
  const { sizeX, sizeZ } = g.world.island
  const w = g.world
  const api = {
    world: {
      height: w.island.height,
      surfaceY: (x: number, z: number) => w.surfaceY(x, z),
      getBlock: (x: number, y: number, z: number) => w.getBlock(x, y, z),
      blockerAt: (x: number, z: number) => g.blockers.at(x, z),
    },
    hooks: g.hooks,
    registry: (id: 'blocks') => g.registries.get(id),
    services: { find: (id: never) => (g.services.has(id) ? g.services.get(id) : undefined) },
    entities: { query: (...parts: never[]) => g.entities.world.with(...parts) },
  } as unknown as PluginApi
  const ground = emptyGround(sizeX, sizeZ)
  readPlaces(api, Config.parse({}), ground)
  readGround(api, Config.parse({}), ground, { x0: 0, z0: 0, x1: sizeX, z1: sizeZ })
  const cell = (r: RockSite) => Math.floor(r.id / PER_CELL)
  const rocks = placeBoulders(ground, layOf(g.worldConfig.seed)).filter((r) => ground.water[cell(r)] === 0)
  return { ground, rocks, cell, big: rocks.filter((r) => r.bars > 0) }
}
const run = (g: Whole, seconds: number) => {
  for (let i = 0; i < seconds * 60; i++) g.tick(1 / 60)
}
const blocked = (g: Whole, x: number, z: number) => g.hooks.run('movement:blocked', false, { x, y: g.world.surfaceY(x, z), z })

describe.each([7, 2, 14, 42])('the cliffs of the island of seed %i', (seed) => {
  it('have stones at their foot that stand on the drawn ground, off everything placed', async () => {
    const g = await wholeIsland(seed)
    run(g, 0.5)
    const { ground, rocks, big } = stones(g)
    expect(rocks.length).toBeGreaterThan(15)
    const land = drawnLand(g)
    const { points } = layOf(seed)
    let shown = 0
    let hidden = 0
    for (const r of rocks) {
      const x = Math.floor(r.x)
      const z = Math.floor(r.z)
      const y = ground.land[x + z * ground.sizeX]!
      const lift = Math.min(
        ...[
          [0, 0],
          [0.4, 0],
          [-0.4, 0],
          [0, 0.4],
          [0, -0.4],
        ].map(([a, b]) => land.hills.lift(r.x + a! * r.size, r.z + b! * r.size, y)),
      )
      const p = points[r.shape]!
      let seen = 0
      for (let i = 0; i < p.length; i += 3) {
        // (its lean is slight: turned only)
        const [px, pz] = [p[i]! * r.size, p[i + 2]! * r.size]
        const over =
          r.y + lift + p[i + 1]! * r.size - land.top(r.x + Math.cos(r.rotY) * px + Math.sin(r.rotY) * pz, r.z - Math.sin(r.rotY) * px + Math.cos(r.rotY) * pz)
        if (over > 0) seen++
        // its underside is in the ground
        if (p[i + 1]! < 0.02) expect(over).toBeLessThan(0.05)
      }
      // (what lies under the turf's overhang counts as hidden here)
      if (seen / (p.length / 3) <= 0.1) hidden++
      shown += seen / (p.length / 3)
    }
    // (in a corner of a wall a pebble may get lost)
    expect(hidden / rocks.length).toBeLessThan(0.02)
    expect(shown / rocks.length).toBeGreaterThan(0.4)
    // big ones are in the way, and in nothing's way
    for (const r of big) expect(blocked(g, Math.floor(r.x), Math.floor(r.z))).toBe(true)
    for (const e of allWith(g, 'transform')) {
      if (e.biped) continue
      const near = big.filter((r) => Math.floor(r.x) === Math.floor(e.transform.x) && Math.floor(r.z) === Math.floor(e.transform.z))
      expect(near).toEqual([])
    }
  }, 60_000)
})

describe('a stone under a cliff', () => {
  it('lets out whoever was saved where it lies', async () => {
    const g = await wholeIsland(7)
    run(g, 0.5)
    const { big, ground } = stones(g)
    const r = big[0]!
    const y = ground.land[Math.floor(r.x) + Math.floor(r.z) * ground.sizeX]!
    Object.assign(player(g).transform, { x: r.x, y, z: r.z })
    await reopen(g)
    run(g, 3)
    const t = player(g).transform
    expect(Math.hypot(t.x - r.x, t.z - r.z)).toBeGreaterThan(r.bars)
    expect(Math.hypot(t.x - r.x, t.z - r.z)).toBeLessThan(3)
    expect(blocked(g, Math.floor(t.x), Math.floor(t.z))).toBe(false)
  }, 60_000)

  it('is known from inside a room too, and makes way for what has come to stand by it meanwhile', async () => {
    const g = await wholeIsland(7)
    run(g, 0.5)
    const { big, ground } = stones(g)
    const cells = big.map((r) => ({ x: Math.floor(r.x), z: Math.floor(r.z) }))
    const at = ({ x, z }: { x: number; z: number }) => g.hooks.run('movement:blocked', false, { x, y: ground.land[x + z * ground.sizeX]!, z })
    go(g, HOME)
    run(g, 0.5)
    expect(cells.map(at)).toEqual(cells.map(() => true))
    // a tree grown beside it, say
    const { x, z } = cells[0]!
    const side = [-1, 1].map((d) => ({ x: x + d, z })).find((c) => ground.land[c.x + c.z * ground.sizeX] === ground.land[x + z * ground.sizeX] && !at(c))!
    g.entities.spawn({ transform: { x: side.x + 0.5, y: ground.land[x + z * ground.sizeX]!, z: z + 0.5, rotY: 0 }, blocker: { w: 1, d: 1, h: 1 } } as Entity)
    go(g, null)
    run(g, 0.5)
    expect(at(cells[0]!)).toBe(false)
  }, 60_000)

  it('stays where a balloon flies over it, and does not lie where nothing may be put', async () => {
    const g = await wholeIsland(7)
    run(g, 0.5)
    const before = stones(g)
    const { x, z } = before.big[0]!
    g.entities.spawn({ transform: { x, y: g.world.surfaceY(x, z) + 5, z, rotY: 0 }, name: 'balloon' } as Entity)
    expect(stones(g).rocks).toEqual(before.rocks)
    g.hooks.tap('place:blocked', (no, c) => no || (c.x === Math.floor(x) && c.z === Math.floor(z)))
    expect(stones(g).rocks.some((r) => Math.floor(r.x) === Math.floor(x) && Math.floor(r.z) === Math.floor(z))).toBe(false)
  }, 60_000)

  it('is gone once the cliff is, and never comes out of a wall of planks or of land the player put on', async () => {
    const g = await wholeIsland(7)
    run(g, 0.5)
    const { x, y, z } = lawn(g, 9)
    const made = () => {
      const { ground, rocks } = stones(g)
      const near = rocks.filter((r) => r.x > x - 2 && r.x < x + 11 && r.z > z - 2 && r.z < z + 11)
      return { near: near.length, made: ground.made[x + 4 + (z + 4) * ground.sizeX] }
    }
    // planks under a lawn of their own
    for (let i = 0; i < 9; i++) {
      g.world.setBlock(x + i, y, z + 4, 'core:planks')
      g.world.setBlock(x + i, y + 1, z + 4, 'core:grass')
    }
    run(g, 0.5)
    expect(made()).toEqual({ near: 0, made: 1 })
    for (let i = 0; i < 9; i++) for (const k of [1, 0]) g.world.setBlock(x + i, y + k, z + 4, 'air')
    // land put on by hand
    const ground = service(g, 'landscaping:ground')
    expect(ground.work(topOf(g, x + 4, z + 4), 'raise')).toBe(true)
    expect(ground.work(topOf(g, x + 3, z + 4), 'raise')).toBe(true)
    expect(ground.work(topOf(g, x + 4, z + 4), 'raise')).toBe(true)
    run(g, 0.5)
    expect(g.world.surfaceY(x + 4, z + 4)).toBeGreaterThanOrEqual(y + 2)
    expect(made()).toEqual({ near: 0, made: 1 })

    // (one that leans on the cliff, not one lying loose in the open)
    const r = stones(g).big.find((s) => s.id % PER_CELL < LOOSE)!
    const [cx, cz] = [Math.floor(r.x), Math.floor(r.z)]
    const low = g.world.surfaceY(cx, cz)
    for (const [dx, dz] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const)
      while (g.world.surfaceY(cx + dx, cz + dz) > low) g.world.setBlock(cx + dx, g.world.surfaceY(cx + dx, cz + dz) - 1, cz + dz, 'air')
    run(g, 0.5)
    expect(blocked(g, cx, cz)).toBe(false)
  }, 60_000)
})
