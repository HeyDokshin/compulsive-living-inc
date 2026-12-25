/** What stands on the ground stands as high as the ground is drawn: on the island, on an islet, in a room. */
import { describe, expect, it } from 'vitest'
import { DrawnGround } from '../../../src/engine/render/DrawnGround'
import { GroundCover } from '../../../src/engine/render/GroundCover'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'
import { VoxelWorld } from '../../../src/engine/world/VoxelWorld'

/** Where an islet lies: off the island. */
const OFF = 2048
const GROUND = 8

function winter() {
  const uniforms = createSceneUniforms()
  uniforms.terrain.uSnow.value = 0.95
  const island = new VoxelWorld()
  island.reset(8, 8, 32)
  const atlas = { table: {}, detail: { variants: [] } }
  const cover = new GroundCover(uniforms, { world: island } as never, atlas as never, island.palette)
  // the shovel's map of the island says nothing of an islet
  cover.setLayer('snow:cleared', { map: { sizeX: 128, sizeZ: 128, data: new Uint8Array(128 * 128).fill(255) }, snowClear: true })
  const flat = new Set([5])
  const hills = { dirty: false, version: 0, isFlat: (x: number) => flat.has(Math.floor(x)), lift: () => 0.25 }
  const ground = new DrawnGround({
    island: { round: {} as never },
    hills,
    syncHills: () => void Object.assign(hills, { dirty: false, version: hills.version + 1 }),
    cover,
    terrain: () => ({ swell: 0, swellScale: 1 }),
    isDeck: (id) => id === 'piers:deck',
  })
  const islet = new VoxelWorld(island.palette)
  islet.reset(3, 3, 32)
  islet.setOrigin(OFF, OFF)
  for (let x = 0; x < 48; x++) for (let z = 0; z < 48; z++) islet.setId(OFF + x, GROUND - 1, OFF + z, z < 40 ? 'core:grass' : 'piers:deck')
  return { ground, cover, islet, hills }
}

describe('in winter', () => {
  it('on an islet one stands on the snow the shader draws there, with none of the hills of the island', () => {
    const { ground, cover, islet } = winter()
    ground.show(islet, true)
    let deep = 0
    for (let i = 0; i < 40; i++) {
      const [x, z] = [OFF + i + 0.5, OFF + 20.5]
      const drawn = cover.snowDepth(x, z) // (the sum by which the ground's shader raises the land)
      deep = Math.max(deep, drawn)
      expect(ground.snowDepth(x, z)).toBe(drawn)
      expect(ground.lift(x, z)).toBe(drawn)
    }
    expect(deep).toBeGreaterThan(0.2)
  })

  it("no snow lifts one on an islet's pier, nor in a room", () => {
    const { ground, islet } = winter()
    ground.show(islet, true)
    expect(ground.lift(OFF + 20.5, OFF + 44.5)).toBe(0)
    ground.show(islet, false)
    expect(ground.lift(OFF + 20.5, OFF + 20.5)).toBe(0)
    expect(ground.snowDepth(OFF + 20.5, OFF + 20.5)).toBe(0)
  })

  it('back on the island its hills lift one again, but not where a plugin draws the ground', () => {
    const { ground, islet } = winter()
    ground.show(islet, true)
    ground.show(null, true)
    expect(ground.lift(20.5, 20.5)).toBe(0.25) // (shovelled: no snow)
    expect(ground.lift(5.5, 20.5)).toBe(0)
  })

  it('tells when the hills lie differently, made anew by then', () => {
    const { ground, hills } = winter()
    const was = ground.version
    expect(ground.version).toBe(was)
    hills.dirty = true
    expect(ground.version).toBe(was + 1)
    expect(hills.dirty).toBe(false)
  })
})
