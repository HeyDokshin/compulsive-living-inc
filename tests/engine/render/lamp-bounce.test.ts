import { describe, expect, it } from 'vitest'
import { Color } from 'three'
import { LampBounce, type LampBounceSettings } from '../../../src/engine/render/gi/LampBounce'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'
import { LampList } from '../../../src/engine/render/lamps'
import type { BlockTable } from '../../../src/engine/world/mesher/mesher'
import { VoxelWorld } from '../../../src/engine/world/VoxelWorld'

const S: LampBounceSettings = { enabled: true, strength: 1, cell: 1, rays: 48, reach: 5, above: 3, fade: 1, step: 0.2, decay: 1, boxColor: [0.5, 0.5, 0.5] }
const TABLE = {
  kind: new Uint8Array([0, 1]),
  tiles: new Float32Array(0),
  topColor: new Float32Array([0, 0, 0, 0.5, 0.5, 0.5]),
  sideColor: new Float32Array([0, 0, 0, 0.5, 0.5, 0.5]),
} as BlockTable

/** A room's own empty world at (100, 200), with a floor and a red wall told as surfaces. */
function room() {
  const world = new VoxelWorld()
  world.reset(1, 1, 16)
  world.setOrigin(100, 200)
  const uniforms = createSceneUniforms()
  const bounce = new LampBounce(
    uniforms,
    () => TABLE,
    () => [],
  )
  bounce.reflect({ x0: 100, x1: 116, y0: 0, y1: 1, z0: 200, z1: 216 }, new Color(0.5, 0.5, 0.5))
  const offWall = bounce.reflect({ x0: 100, x1: 101, y0: 1, y1: 5, z0: 200, z1: 216 }, new Color(0.8, 0.05, 0.05))
  bounce.use(world)
  const lamps = new LampList()
  /** A second of frames with the lamp at this brightness (0: out). */
  const run = (brightness: number | (() => number), seconds = 1, gain = 1) => {
    for (let t = 0; t < seconds; t += 0.05) {
      lamps.clear()
      lamps.add(104.5, 2.5, 208.5, 1, 0.8, 0.5, typeof brightness === 'number' ? brightness : brightness(), 6)
      bounce.collect(lamps, 1)
      bounce.update(0.05, world, gain, S)
    }
  }
  const u = uniforms.gi
  const light = () => {
    const d = u.uGILamps.value.image.data as Uint8Array
    let sum = 0
    for (let i = 0; i < d.length; i += 4) sum += d[i]!
    return sum
  }
  return { bounce, world, run, u, light, offWall }
}

describe('lamp bounce in the picture', () => {
  it('a lamp by a red wall: light fades in, red, placed by the room’s own corner', () => {
    const r = room()
    r.run(1, 0.5)
    const early = r.light()
    r.run(1, 3)
    expect(r.u.uGILampsOn.value).toBe(1)
    expect(r.light()).toBeGreaterThan(early)
    expect(r.u.uGILampsOrigin.value.x).toBe(100)
    expect(r.u.uGILampsOrigin.value.z).toBe(200)
    expect(r.bounce.bakes).toBe(1)
  })

  it('a steady lamp is not baked again; a brighter one is', () => {
    const r = room()
    r.run(1, 3)
    r.run(1.05, 2)
    expect(r.bounce.bakes).toBe(1)
    r.run(1.6, 2)
    expect(r.bounce.bakes).toBe(2)
  })

  it('a flickering flame is baked once, at its mean', () => {
    const r = room()
    let t = 0
    r.run(() => 0.8 + 0.2 * Math.sin((t += 0.05) * 11), 6)
    expect(r.bounce.bakes).toBe(1)
  })

  it('all lamps brightening together at dusk is one bake, scaled in the picture', () => {
    const r = room()
    r.run(0.3, 2, 0.3)
    const dim = r.u.uGILampsGain.value
    r.run(1, 2, 1)
    expect(r.bounce.bakes).toBe(1)
    expect(r.u.uGILampsGain.value).toBeGreaterThan(dim * 3)
  })

  it('the lamp put out: the light fades to nothing', () => {
    const r = room()
    r.run(1, 3)
    r.run(0, 0.3)
    expect(r.light()).toBeGreaterThan(0)
    r.run(0, 3)
    expect(r.light()).toBe(0)
    expect(r.u.uGILampsOn.value).toBe(0)
  })

  it('leaving the room: nothing of its light is left at once', () => {
    const r = room()
    r.run(1, 3)
    const island = new VoxelWorld()
    island.reset(1, 1, 16)
    r.bounce.use(island)
    expect(r.light()).toBe(0)
    expect(r.u.uGILampsOn.value).toBe(0)
  })

  it('a surface taken away is baked without', () => {
    const r = room()
    r.run(1, 3)
    const red = r.light()
    r.offWall()
    r.run(1, 4)
    expect(r.bounce.bakes).toBe(2)
    expect(r.light()).toBeLessThan(red)
  })

  it('switched off in the settings: no light, no baking', () => {
    const r = room()
    for (let i = 0; i < 40; i++) r.bounce.update(0.05, r.world, 1, { ...S, enabled: false })
    expect(r.bounce.bakes).toBe(0)
    expect(r.u.uGILampsOn.value).toBe(0)
  })
})
