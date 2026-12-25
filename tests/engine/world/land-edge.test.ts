/** The bend of the land's edges as what stands on it asks for it, and the level shelves under what is in the way. */
import { describe, expect, it } from 'vitest'
import { EngineConfigSchema } from '../../../src/engine/engineConfig'
import type { BlockAtlas } from '../../../src/engine/render/BlockAtlas'
import type { ChunkRenderer } from '../../../src/engine/render/ChunkRenderer'
import { IslandHills } from '../../../src/engine/render/IslandHills'
import { landParams } from '../../../src/engine/render/look'
import type { Entity } from '../../../src/engine/types'
import { decodeWorld, encodeWorld } from '../../../src/engine/save/codec'
import { LandEdge } from '../../../src/engine/world/land/edge'
import type { HillField } from '../../../src/engine/world/land/hills'
import { shelfAt } from '../../../src/engine/world/land/shelf'
import { VoxelWorld } from '../../../src/engine/world/VoxelWorld'
import { table } from './landFixtures'

const terrain = EngineConfigSchema.parse({}).render.terrain
const p = landParams({ ...terrain, shoreWarp: 0 })!
const NONE = new Float32Array(0)

/** Ground one stands on at 5; a terrace at 7 from x 20 on; the sea west of x 6. */
function world(): VoxelWorld {
  const w = new VoxelWorld()
  w.reset(3, 3, 16)
  for (let x = 0; x < 48; x++)
    for (let z = 0; z < 48; z++) {
      w.fillColumn(x, z, 0, x >= 20 ? 7 : x < 6 ? 4 : 5, 1)
      if (x < 6) w.fillColumn(x, z, 4, 5, 2)
    }
  return w
}
const edgeOf = (w: VoxelWorld) => new LandEdge(w, () => table)

describe('the edges of the land', () => {
  it('bend down towards the brink, and level ground does not', () => {
    const e = edgeOf(world())
    expect(e.bend(p, NONE, 12.5, 12.5)).toBe(0)
    expect(e.bend(p, NONE, 20.5, 12.5)).toBe(0)
    expect(e.bend(p, NONE, 20.25, 12.5)).toBeCloseTo(-terrain.edgeBend * 0.25)
    expect(e.bend(p, NONE, 20.001, 12.5)).toBeCloseTo(-terrain.edgeBend, 2)
    expect(e.bend(p, NONE, 6.001, 12.5)).toBeCloseTo(-terrain.shoreDrop, 2)
  })

  it('of two levels that meet, say which is meant by the height one stands at', () => {
    const e = edgeOf(world())
    // (just over the brink, still on the way down from the terrace; on the ground below; half-way)
    expect(e.bend(p, NONE, 19.999, 12.5, 7)).toBeCloseTo(-terrain.edgeBend, 2)
    expect(e.bend(p, NONE, 19.999, 12.5, 5)).toBe(0)
    expect(e.bend(p, NONE, 19.999, 12.5, 6.5)).toBeCloseTo(-terrain.edgeBend, 2)
  })

  it('are read anew once a block has changed', () => {
    const w = world()
    const e = edgeOf(w)
    expect(e.bend(p, NONE, 30.1, 30.5)).toBe(0)
    w.fillColumn(29, 30, 5, 7, 0)
    expect(e.bend(p, NONE, 30.1, 30.5)).toBeLessThan(-0.15)
  })

  it('are read anew once another island of the same size has been loaded', () => {
    const w = new VoxelWorld()
    w.reset(3, 3, 16)
    const terrace = world()
    for (const from of [terrace, w]) for (let n = 0; n < 3; n++) from.palette.num(`t:${n}`)
    for (let x = 0; x < 48; x++) for (let z = 0; z < 48; z++) w.fillColumn(x, z, 0, 5, 1)
    const e = edgeOf(w)
    expect(e.bend(p, NONE, 20.001, 12.5)).toBe(0)
    decodeWorld(encodeWorld(terrace, {}), w)
    expect(e.bend(p, NONE, 20.001, 12.5)).toBeCloseTo(-terrain.edgeBend, 2)
  })
})

describe('the shelf under what stands at an edge', () => {
  const setup = () => {
    const w = world()
    w.dirty.clear()
    const island = { world: w, round: p, hills: null as HillField | null, shelves: [] as ChunkRenderer['shelves'] }
    const things: Entity[] = []
    const hills = new IslandHills(island as unknown as ChunkRenderer, { table } as unknown as BlockAtlas, things)
    hills.sync(false, { ...terrain, hills: 0 }, 1, () => false)
    const sync = () => hills.sync(true, { ...terrain, hills: 0 }, 1, () => false)
    return { w, island, things, hills, sync }
  }

  it('is level, and beside it the edge bends as ever', () => {
    const { w, things, hills, sync, island } = setup()
    const crate = { transform: { x: 20.5, y: 7, z: 12.5, rotY: 0 }, blocker: { w: 1, d: 1 } } as Entity
    const free = hills.lift(20.02, 15.5)
    things.push(crate)
    hills.blockerChanged(crate)
    expect(hills.dirty).toBe(true)
    sync()
    const mid = hills.lift(20.5, 12.5)
    for (const [x, z] of [
      [20.02, 12.5],
      [20.02, 12.05],
      [20.9, 12.9],
    ] as const)
      expect(hills.lift(x, z)).toBeCloseTo(mid, 5)
    expect(hills.lift(20.02, 15.5)).toBe(free)
    // not for the ground below
    expect(shelfAt(island.shelves[w.chunkIndex(1, 0)]!, 20.5, 12.5, { w: 0, level: 0 }, 5).w).toBe(0)
  })

  it('has only the chunks round it drawn anew, where it was and where it is', () => {
    const { w, things, hills, sync } = setup()
    const crate = { transform: { x: 24.5, y: 7, z: 24.5, rotY: 0 }, blocker: { w: 1, d: 1 } } as Entity
    things.push(crate)
    hills.blockerChanged(crate)
    sync()
    expect([...w.dirty]).toEqual([w.chunkIndex(1, 1)])
    w.dirty.clear()
    crate.transform!.x = 40.5
    hills.blockerChanged(crate)
    sync()
    expect([...w.dirty].sort()).toEqual([w.chunkIndex(1, 1), w.chunkIndex(2, 1)].sort())
    expect(hills.dirty).toBe(false)
  })
})
