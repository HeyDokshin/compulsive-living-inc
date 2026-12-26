import { describe, expect, it } from 'vitest'
import { fitting } from '../../../src/plugins/items/held'

describe('furniture in the hand', () => {
  it('is a small copy of itself, small things are as they are', () => {
    // a sofa two blocks long, drawn 16 to a block, and a vase
    expect(fitting({ size: [32, 14, 15], scale: 1 / 16 }, 0.44)).toBeCloseTo(0.22)
    expect(fitting({ size: [6, 7, 6], scale: 1 / 16 }, 0.44)).toBe(1)
    // however fine the grid
    expect(fitting({ size: [64, 28, 30], scale: 1 / 32 }, 0.44)).toBeCloseTo(0.22)
  })
})
