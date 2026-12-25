/** The cloth of a tent: where it hangs, that it meets the ground and the ridge, and that the way in is open. */
import { describe, expect, it } from 'vitest'
import { Config } from '../../../src/plugins/rooms/config'
import { clothHeight, flapAt, flapEdge, gableAt, slopeAt, tentIn, type Point, type Way } from '../../../src/plugins/rooms/tentShape'

const shape = Config.parse({}).tent
const p: Point = [0, 0, 0]

describe('the cloth of a tent', () => {
  it('is lowest at its sides and highest under the ridge', () => {
    expect(clothHeight(shape, 0)).toBeCloseTo(shape.ridge)
    expect(clothHeight(shape, shape.half + 0.1)).toBe(0)
    for (let x = 0; x < 2.4; x += 0.1) expect(clothHeight(shape, x + 0.1)).toBeLessThan(clothHeight(shape, x))
    // a grown neighbour stands up in the outer cells (1.4), a picture hangs in the two middle ones
    expect(clothHeight(shape, 1.5)).toBeGreaterThan(1.4)
    expect(clothHeight(shape, 1)).toBeGreaterThan(2)
  })

  it('goes from the ground to the ridge, never lower than what fits under it', () => {
    for (const side of [-1, 1])
      for (let u = 0; u <= 1; u += 0.05) {
        slopeAt(shape, side, 4, u, 0, p)
        expect(p).toEqual([side * shape.half, 0, u * 4])
        slopeAt(shape, side, 4, u, 1, p)
        expect(p[0]).toBeCloseTo(0, 1)
        expect(p[1]).toBeCloseTo(shape.ridge, 1)
        for (let v = 0.25; v < 1; v += 0.05) {
          slopeAt(shape, side, 4, u, v, p)
          expect(p[1]).toBeGreaterThan(clothHeight(shape, Math.abs(p[0])) - 0.08)
        }
      }
  })

  it('closes the back up to the slopes', () => {
    for (let u = 0; u <= 1; u += 0.1) {
      gableAt(shape, u, 1, p)
      expect(p[1]).toBeGreaterThanOrEqual(clothHeight(shape, Math.abs(p[0]) * 0.999) - 1e-6)
      expect(Math.abs(p[2])).toBeLessThan(0.05)
    }
  })

  it('leaves the door open where one walks in', () => {
    // the door's cell of a room of six is half a block to the east of the middle
    const { x } = tentIn({ x0: 10, z0: 10, w: 6, d: 6 })
    expect(x).toBe(13)
    const way: Way = { from: -0.06, to: 1.12, tied: 0.95 }
    for (let y = 0; y <= 1.3; y += 0.1) {
      expect(flapEdge(shape, way, -1, y)).toBeLessThan(0.15)
      expect(flapEdge(shape, way, 1, y)).toBeGreaterThan(0.85)
    }
    flapAt(shape, way, 1, 0, 1, p)
    expect(p[0]).toBeCloseTo(0)
    expect(p[1]).toBeCloseTo(shape.ridge)
  })
})
