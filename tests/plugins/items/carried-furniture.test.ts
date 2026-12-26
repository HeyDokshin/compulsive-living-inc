import { describe, expect, it } from 'vitest'
import { onPalm } from '../../../src/plugins/items/held'

const box = (min: [number, number, number], max: [number, number, number]) => ({
  min: { x: min[0], y: min[1], z: min[2] },
  max: { x: max[0], y: max[1], z: max[2] },
})

describe('furniture in the hand', () => {
  it('is a small copy of itself, small things are as they are', () => {
    // a sofa two blocks long and a vase, drawn 16 to a block
    expect(onPalm(box([-16, 0, -8], [16, 14, 7]), 1 / 16, 0.44).size).toBeCloseTo(0.22)
    expect(onPalm(box([-3, 0, -3], [3, 7, 3]), 1 / 16, 0.44).size).toBe(1)
    // however fine the grid
    expect(onPalm(box([-32, 0, -16], [32, 28, 14]), 1 / 32, 0.44).size).toBeCloseTo(0.22)
  })

  it('stands on the palm by its middle: a clock drawn up on the wall behind its cell does not hang beside the hand', () => {
    const at = onPalm(box([-4, 6, -8], [4, 18, -6]), 1 / 16, 0.44)
    expect([at.x, at.y, at.z].map((v) => v + 0)).toEqual([0, -6, 7])
  })
})
