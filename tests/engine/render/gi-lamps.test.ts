import { describe, expect, it } from 'vitest'
import { GiBaker, type GiBox, type GiVolume, type GiWorld } from '../../../src/engine/render/gi/irradiance'
import { LAMP_SIZE, LampField, type LampParams } from '../../../src/engine/render/gi/lampField'

const P: LampParams = { cell: 1, rays: 96, reach: 8, above: 3, range: 1, decay: 1 }
const FLOOR = 1
const RED = 2
const STONE = 3

/** A grey floor one block thick, with whatever `edit` adds. */
function world(sx: number, sy: number, sz: number, edit?: (set: (x: number, y: number, z: number, b: number) => void) => void, boxes: GiBox[] = []): GiWorld {
  const vol = new Uint16Array(sx * sy * sz)
  const set = (x: number, y: number, z: number, b: number) => (vol[x + z * sx + y * sx * sz] = b)
  for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++) set(x, 0, z, FLOOR)
  edit?.(set)
  const colors = new Float32Array([0, 0, 0, 0.4, 0.4, 0.4, 0.8, 0.05, 0.05, 0.5, 0.5, 0.5])
  return { vol, sx, sy, sz, solid: new Uint8Array([0, 1, 1, 1]), topColor: colors, sideColor: colors, boxes, boxColor: [0.5, 0.5, 0.5] }
}

/** Lamps as the field takes them: x, y, z, r, g, b, reach each. */
const lamps = (...l: number[][]) => new Float32Array(l.flat())
const WARM = [1, 0.8, 0.5]

/** Probe (rgb bounce, share from the floor) at a block of the grid. */
function probe(v: GiVolume, x: number, y: number, z: number): [number, number, number, number] {
  const i = (Math.floor(x / v.cell[0]) + (y - v.origin[1]) * v.nx + Math.floor(z / v.cell[2]) * v.nx * v.ny) * 4
  return [v.data[i]! / 255, v.data[i + 1]! / 255, v.data[i + 2]! / 255, v.data[i + 3]! / 255]
}

/** A room-sized floor with a red wall along x = 2. */
const redWall = () =>
  world(20, 8, 16, (set) => {
    for (let y = 1; y < 5; y++) for (let z = 2; z < 14; z++) set(2, y, z, RED)
  })

describe('light of lamps bounced off what is around', () => {
  it('a lamp has seven numbers', () => {
    expect(LAMP_SIZE).toBe(7)
  })

  it('by a red wall the bounce is red; far beyond the lamp there is none', () => {
    const f = new LampField(new GiBaker(redWall()), P)
    const v = f.update(lamps([5.5, 2.5, 8.5, ...WARM, 5]), 1, null, 0)
    const [r, g, b] = probe(v, 3, 2, 8)
    expect(r).toBeGreaterThan(0.02)
    expect(r).toBeGreaterThan(g * 1.5)
    expect(r).toBeGreaterThan(b * 2)
    expect(probe(v, 18, 2, 8)[0]).toBe(0)
  })

  it('with no lamp there is no light at all', () => {
    const v = new LampField(new GiBaker(redWall()), P).update(lamps(), 0, null, 0)
    expect(v.data.every((x) => x === 0)).toBe(true)
  })

  it('a wall between the lamp and a surface keeps the light from it', () => {
    // the lamp at x = 5; a stone wall at x = 9 hides the floor beyond
    const w = world(20, 8, 16, (set) => {
      for (let y = 1; y < 7; y++) for (let z = 0; z < 16; z++) set(9, y, z, STONE)
    })
    const v = new LampField(new GiBaker(w), P).update(lamps([5.5, 2.5, 8.5, ...WARM, 9]), 1, null, 0)
    expect(probe(v, 7, 1, 8)[0]).toBeGreaterThan(0.01)
    expect(probe(v, 11, 1, 8)[0]).toBe(0)
  })

  it('over a lit floor most of the bounce is the floor’s own; by the wall less of it', () => {
    const v = new LampField(new GiBaker(redWall()), P).update(lamps([8.5, 2.5, 8.5, ...WARM, 6]), 1, null, 0)
    expect(probe(v, 10, 1, 8)[3]).toBeGreaterThan(0.8)
    expect(probe(v, 3, 3, 8)[3]).toBeLessThan(probe(v, 10, 1, 8)[3])
  })

  it('a box of a colour sends its colour back', () => {
    const blue: GiBox = { x0: 2, x1: 3, y0: 1, y1: 5, z0: 2, z1: 14, color: [0.05, 0.1, 0.8] }
    const v = new LampField(new GiBaker(world(20, 8, 16, undefined, [blue])), P).update(lamps([5.5, 2.5, 8.5, ...WARM, 5]), 1, null, 0)
    const [r, , b] = probe(v, 3, 2, 8)
    expect(b).toBeGreaterThan(r * 2)
  })

  it('a lamp set in the face of a thing still lights what is before it', () => {
    // a house as a box; its lamp sits just inside the wall
    const house: GiBox = { x0: 0, x1: 4, y0: 1, y1: 6, z0: 4, z1: 12 }
    const v = new LampField(new GiBaker(world(20, 8, 16, undefined, [house])), P).update(lamps([3.8, 2.5, 8.5, ...WARM, 6]), 1, null, 0)
    expect(probe(v, 6, 1, 8)[0]).toBeGreaterThan(0.01)
  })

  /** A long hall: two lamps far apart. */
  const hall = () => world(48, 8, 16)
  const NARROW: LampParams = { ...P, reach: 4 }
  const A = [5.5, 2.5, 8.5, ...WARM, 4]
  const B = [40.5, 2.5, 8.5, ...WARM, 4]
  const AT_B = new Float32Array([40.5, 2.5, 8.5, 4])

  it('adding a lamp recomputes only around it, and the result is that of a full bake', () => {
    const full = new LampField(new GiBaker(hall()), NARROW).update(lamps(A, B), 2, null, 0)
    const f = new LampField(new GiBaker(hall()), NARROW)
    f.update(lamps(A), 1, null, 0)
    const part = f.update(lamps(A, B), 2, AT_B, 1)
    expect(Array.from(part.data)).toEqual(Array.from(full.data))
    expect(part.data.some((x) => x > 0)).toBe(true)
    expect(f.touched).toBeLessThan(full.nx * full.ny * full.nz * 0.5)
  })

  it('a lamp put out leaves nothing behind', () => {
    const alone = new LampField(new GiBaker(hall()), NARROW).update(lamps(A), 1, null, 0)
    const f = new LampField(new GiBaker(hall()), NARROW)
    f.update(lamps(A, B), 2, null, 0)
    const after = f.update(lamps(A), 1, AT_B, 1)
    expect(Array.from(after.data)).toEqual(Array.from(alone.data))
    const dark = f.update(lamps(), 0, new Float32Array([5.5, 2.5, 8.5, 4]), 1)
    expect(dark.data.every((x) => x === 0)).toBe(true)
  })
})
