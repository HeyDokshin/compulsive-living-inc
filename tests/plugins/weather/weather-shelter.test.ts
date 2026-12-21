import { describe, expect, it } from 'vitest'
import { stampCrown } from '../../../src/plugins/weather/shelter'

describe('the shelter of the crowns', () => {
  const at = (d: Uint8Array, x: number, z: number) => d[x + z * 8]!
  it('is full under the trunk, fades to the reach and is none beyond it', () => {
    const d = new Uint8Array(64)
    stampCrown(d, 8, 8, 3.5, 3.5, 2)
    expect(at(d, 3, 3)).toBe(255)
    expect(at(d, 4, 3)).toBeGreaterThan(0)
    expect(at(d, 4, 3)).toBeLessThan(255)
    expect(at(d, 6, 3)).toBe(0)
    expect(at(d, 3, 0)).toBe(0)
  })
  it('two crowns keep the deeper shelter, and one at the edge stays on the map', () => {
    const d = new Uint8Array(64)
    stampCrown(d, 8, 8, 3.5, 3.5, 2)
    const before = at(d, 4, 3)
    stampCrown(d, 8, 8, 5.5, 3.5, 2)
    expect(at(d, 4, 3)).toBe(before)
    expect(at(d, 5, 3)).toBe(255)
    stampCrown(d, 8, 8, 0.5, 7.5, 3)
    stampCrown(d, 8, 8, -5, 20, 2)
    expect(at(d, 0, 7)).toBe(255)
  })
})
