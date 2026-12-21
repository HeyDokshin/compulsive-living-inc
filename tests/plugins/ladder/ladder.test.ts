import { describe, expect, it } from 'vitest'
import { climbAt } from '../../../src/plugins/ladder/climb'

describe('climbing a ladder', () => {
  const ledge = { x: 4.5, z: 6.5, dx: 1, dz: 0, low: 8, high: 10 }
  const at = (up: boolean, k: number) => climbAt(ledge, up, up ? { x: 4.2, y: 8, z: 6.5 } : { x: 5.5, y: 10, z: 6.5 }, k, { x: 0, y: 0, z: 0 })
  it('starts where one stands and ends in the middle of the other cell', () => {
    expect(at(true, 0)).toEqual({ x: 4.2, y: 8, z: 6.5 })
    expect(at(true, 1)).toEqual({ x: 5.5, y: 10, z: 6.5 })
    expect(at(false, 0)).toEqual({ x: 5.5, y: 10, z: 6.5 })
    expect(at(false, 1)).toEqual({ x: 4.5, y: 8, z: 6.5 })
  })
  it('goes straight up along the wall, never jumping', () => {
    let last = at(true, 0)
    for (let i = 1; i <= 200; i++) {
      const p = at(true, i / 200)
      expect(Math.hypot(p.x - last.x, p.y - last.y, p.z - last.z)).toBeLessThan(0.06)
      expect(p.y).toBeGreaterThanOrEqual(last.y)
      last = p
    }
  })
})
