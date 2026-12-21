import { describe, expect, it } from 'vitest'
import { eavePoints, fallTime } from '../../../src/plugins/weather/eaves'
import { eaveRate } from '../../../src/plugins/weather/drip'
import { stampWalls } from '../../../src/plugins/weather/shelter'

describe('the eaves', () => {
  it('drip at fixed points round the building, just off its walls', () => {
    const out: number[] = []
    eavePoints(10, 20, 4, 3, 1.5, 0.3, out)
    expect(out.length % 2).toBe(0)
    expect(out.length / 2).toBeGreaterThanOrEqual(8)
    for (let i = 0; i < out.length; i += 2) {
      const x = out[i]!
      const z = out[i + 1]!
      const inside = x > 10 && x < 14 && z > 20 && z < 23
      expect(inside).toBe(false)
      // (no further than the overhang from the footprint)
      expect(Math.max(10 - x, x - 14, 20 - z, z - 23)).toBeCloseTo(0.3)
    }
    const again: number[] = []
    eavePoints(10, 20, 4, 3, 1.5, 0.3, again)
    expect(again).toEqual(out)
  })
  it('a drop takes longer from a higher roof', () => {
    expect(fallTime(2, 9.8)).toBeCloseTo(Math.sqrt(4 / 9.8))
    expect(fallTime(4, 9.8)).toBeGreaterThan(fallTime(2, 9.8))
    expect(fallTime(-1, 9.8)).toBe(0)
  })
  it('drip in the rain and on after it while the shelter is damp; not in a room, not onto snow', () => {
    expect(eaveRate(1, 1.7, 1, 2, 0)).toBeCloseTo(2)
    expect(eaveRate(0.5, 0, 1, 2, 0)).toBeCloseTo(1)
    expect(eaveRate(0, 0, 1, 2, 0)).toBe(0)
    expect(eaveRate(1, 1, 0, 2, 0)).toBe(0)
    expect(eaveRate(1, 0, 1, 2, 1)).toBe(0)
  })
})

describe('the seam at the foot of a wall', () => {
  it('is a ring one cell wide round the building, kept on the map', () => {
    const d = new Uint8Array(100)
    stampWalls(d, 10, 10, 3, 4, 2, 2)
    const at = (x: number, z: number) => d[x + z * 10]!
    expect(at(2, 3)).toBe(255)
    expect(at(5, 6)).toBe(255)
    expect(at(3, 4)).toBe(255)
    expect(at(1, 4)).toBe(0)
    expect(at(6, 4)).toBe(0)
    stampWalls(d, 10, 10, 8, 8, 4, 4)
    stampWalls(d, 10, 10, -9, -9, 2, 2)
    expect(at(9, 9)).toBe(255)
    expect(at(0, 0)).toBe(0)
  })
})
