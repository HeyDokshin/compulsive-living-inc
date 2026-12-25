import { describe, expect, it } from 'vitest'
import { RockClearance } from '../../../src/plugins/boulders/clearance'

describe('the room rocks leave in the water', () => {
  it('checks overhanging stones across cell boundaries and forgets the old bounds of a piece built anew', () => {
    const r = new RockClearance(64)
    r.add(3.15, 4.5, 0.32, 4, 6, 1)
    r.add(9.5, 4.5, 0.32, 4, 6, 2)
    expect(r.blocked(2.78, 4.5, 0.1, 5, 6)).toBe(true)
    expect(r.blocked(2.78, 4.5, 0.02, 5, 6)).toBe(false)
    expect(r.blocked(3.15, 4.5, 0.1, 7, 8)).toBe(false)
    r.drop(1)
    expect(r.blocked(3.15, 4.5, 0.1, 5, 6)).toBe(false)
    expect(r.blocked(9.5, 4.5, 0.1, 5, 6)).toBe(true)
  })
})
