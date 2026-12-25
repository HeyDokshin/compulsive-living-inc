import { PerspectiveCamera, Matrix4 } from 'three'
import { describe, expect, it } from 'vitest'
import { CastSight, type ShadowSquare } from '../../../src/engine/render/CastSight'
import { LowGround } from '../../../src/engine/render/LowGround'
import { Sight, type Roll } from '../../../src/engine/render/Sight'
import { VoxelWorld } from '../../../src/engine/world/VoxelWorld'

/** The game's closest view: over (32, 5, 32), looking to −z, 30° down. */
function closeUp(near = 0.4, z = 32) {
  const camera = new PerspectiveCamera(22, 1.6, near, 300)
  camera.position.set(32, 5 + 5.3, z + 9.2)
  camera.lookAt(32, 5, z)
  camera.updateMatrixWorld()
  const matrix = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
  const tanH = Math.tan((11 * Math.PI) / 180)
  return { x: camera.position.x, y: camera.position.y, z: camera.position.z, fx: 0, fz: -1, tanW: tanH * 1.6, tanH, matrix: matrix.elements, near }
}
const flat: Roll = { k: 0, x: 32, z: 32, dx: 0, dz: -1 }
const rolled: Roll = { ...flat, k: 0.02 }
/** Level ground at 5 with a bank up to 6 from z = 28 to 24. */
const bank = (_x: number, z: number) => (z < 28 && z > 24 ? 6 : 5)

describe('what the picture shows', () => {
  it('is what the lens takes in', () => {
    const s = new Sight()
    s.aim(closeUp(), flat, null, 0, 0)
    expect(s.seen(32, 5, 32, 0.3)).toBe(true)
    expect(s.seen(34.8, 5, 32, 0.3)).toBe(true)
    expect(s.seen(37, 5, 32, 0.3)).toBe(false)
    expect(s.seen(37, 5, 32, 3)).toBe(true) // a big thing reaches in
    expect(s.seen(32, 5, 44, 0.3)).toBe(false) // behind the camera
  })
  it('follows the roll of the world: what is far sinks out of the top of the picture', () => {
    const s = new Sight()
    s.aim(closeUp(), flat, null, 0, 0)
    expect(s.seen(32, 6.2, 24, 0.3)).toBe(false)
    s.aim(closeUp(), rolled, null, 0, 0)
    expect(s.seen(32, 6.2, 24, 0.3)).toBe(true)
  })
  it('leaves out what is behind a rise of the ground, and keeps what looks over it', () => {
    const s = new Sight()
    s.aim(closeUp(), rolled, bank, 1, 0.3)
    expect(s.seen(32, 5.3, 30, 0.3)).toBe(true) // before the bank
    expect(s.seen(32, 6.1, 27.5, 0.3)).toBe(true) // on it
    expect(s.seen(32, 5.3, 16, 0.3)).toBe(false) // in the hollow behind it
    expect(s.seen(32, 8.5, 16, 4)).toBe(true) // a tree there shows over it
    s.aim(closeUp(), rolled, null, 0, 0.3)
    expect(s.seen(32, 5.3, 16, 0.3)).toBe(true) // …and all of it while no ground hides anything
  })
  it('says of wide and flat things (a pond) whether all of them is behind a rise', () => {
    const s = new Sight()
    s.aim(closeUp(), rolled, bank, 1, 0.3)
    expect(s.hides(32, 8, 2, 5)).toBe(true)
    expect(s.hides(32, 8, 2, 12)).toBe(false) // as high as a tower
    expect(s.hides(32, 31, 2, 5)).toBe(false) // before the bank
    s.aim(closeUp(), rolled, null, 0, 0.3)
    expect(s.hides(32, 8, 2, 5)).toBe(false)
  })
  it('sees through ground that is cut away before the lens', () => {
    const s = new Sight()
    s.aim(closeUp(20), rolled, bank, 1, 0.3)
    expect(s.seen(32, 5.3, 16, 0.3)).toBe(true)
  })
  it('has a new version when the view moved, not at every tremor', () => {
    const s = new Sight()
    s.aim(closeUp(), rolled, bank, 1, 0.3)
    const was = s.version
    s.aim(closeUp(0.4, 32.05), rolled, bank, 1, 0.3)
    expect(s.version).toBe(was)
    s.aim(closeUp(0.4, 32.5), rolled, bank, 1, 0.3)
    expect(s.version).toBe(was + 1)
    s.aim(closeUp(0.4, 32.5), rolled, bank, 2, 0.3)
    expect(s.version).toBe(was + 2) // the ground changed
  })
  it('tells how large things look by how far they are', () => {
    const s = new Sight()
    s.aim(closeUp(), flat, null, 0, 0)
    expect(s.spanAt(new Float64Array([32, 5, 32, 0]), 0)).toBeCloseTo(2 * Math.tan((11 * Math.PI) / 180) * Math.hypot(5.3, 9.2), 3)
    expect(s.spanAt(new Float64Array([32, 5, 20, 0]), 0)).toBeGreaterThan(s.spanAt(new Float64Array([32, 5, 32, 0]), 0))
  })
})

describe('whose shadows are wanted', () => {
  const low = Math.PI / 6
  const square: ShadowSquare = {
    sun: { x: Math.cos(low), y: Math.sin(low), z: 0 },
    right: { x: 0, y: 0, z: -1 },
    up: { x: -Math.sin(low), y: Math.cos(low), z: 0 },
    at: { x: 32, y: 5, z: 32 },
    half: 12,
  }
  const cast = (on = true) => {
    const sight = new Sight()
    sight.aim(closeUp(), flat, null, 0, 0)
    const c = new CastSight(sight)
    c.aim(on, square)
    return c
  }
  it('of what stands towards the sun, near enough for its shadow to reach into the picture', () => {
    const c = cast()
    expect(c.casts(37, 5.5, 32, 0.5, false)).toBe(true)
    expect(c.casts(25, 5.5, 32, 0.5, false)).toBe(false) // away from the sun: it falls further away
    expect(c.casts(48, 5.5, 32, 0.5, false)).toBe(false)
  })
  it('also from up on a terrace', () => {
    expect(cast().casts(39.5, 8, 32, 0.5, false)).toBe(true)
  })
  it('not of what the shadow map does not reach, though it is in the picture', () => {
    const c = cast()
    expect(c.casts(32, 5, 32, 0.5, true)).toBe(true)
    expect(c.casts(32, 5, 10, 0.5, true)).toBe(false)
    expect(cast(false).casts(32, 5, 32, 0.5, true)).toBe(false)
  })
})

describe('the least height of the ground', () => {
  const world = () => {
    const w = new VoxelWorld()
    w.reset(2, 2, 12)
    const dirt = w.palette.num('t:dirt')
    const water = w.palette.num('t:water')
    for (let z = 0; z < 32; z++) for (let x = 0; x < 32; x++) w.fillColumn(x, z, 0, x < 16 ? 4 : 7, dirt)
    w.set(8, 4, 8, water)
    return { w, solid: (n: number) => n === dirt }
  }
  it('is the least of the cells round, of solid blocks alone', () => {
    const { w, solid } = world()
    const g = new LowGround()
    g.sync(w, solid)
    expect(g.at(8.5, 8.5)).toBe(4) // the water on it does not count
    expect(g.at(20, 8)).toBe(7)
    expect(g.at(16, 8)).toBe(4) // at the foot of the step, and on its edge
    expect(g.at(-3, 8)).toBe(0)
  })
  it('follows what is dug, over the edge of a chunk too, and says so', () => {
    const { w, solid } = world()
    const g = new LowGround()
    g.sync(w, solid)
    const was = g.version
    g.sync(w, solid)
    expect(g.version).toBe(was)
    w.set(20, 6, 16, 0)
    g.sync(w, solid)
    expect(g.version).toBeGreaterThan(was)
    expect(g.at(20, 15)).toBe(6)
    expect(g.at(20, 14)).toBe(7)
  })
})
