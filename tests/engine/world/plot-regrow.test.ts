import { describe, expect, it } from 'vitest'
import { regrow, regrowPlot } from '../../../src/engine/world/plot'

describe('a square plot grown in place', () => {
  it('keeps its front and right edges where they were: it grows to the back and left', () => {
    // a 3 × 3 home in the middle of cells 10…12 becomes 4 × 4 over cells 9…12
    expect(regrow({ x: 11.5, z: 11.5 }, 3, 4)).toEqual({ x: 11, z: 11 })
    // a 4 × 4 house on cells 10…13 becomes 5 × 5 over 9…13
    expect(regrow({ x: 12, z: 12 }, 4, 5)).toEqual({ x: 11.5, z: 11.5 })
  })

  it('leaves a plot of the same size alone', () => {
    expect(regrow({ x: 12, z: 12 }, 4, 4)).toEqual({ x: 12, z: 12 })
  })
})

describe('a plot of any shape grown in place', () => {
  it('keeps its front and right edges: a 3 × 2 stall on cells x 10…12, z 20…21 becomes 7 × 5 over x 6…12, z 17…21', () => {
    expect(regrowPlot({ x: 11.5, z: 21 }, { w: 3, d: 2 }, { w: 7, d: 5 })).toEqual({ x: 9.5, z: 19.5 })
  })

  it('is the square one for a square plot, and leaves the same size alone', () => {
    expect(regrowPlot({ x: 12, z: 12 }, { w: 4, d: 4 }, { w: 5, d: 5 })).toEqual(regrow({ x: 12, z: 12 }, 4, 5))
    expect(regrowPlot({ x: 12, z: 12 }, { w: 4, d: 4 }, { w: 4, d: 4 })).toEqual({ x: 12, z: 12 })
  })
})
