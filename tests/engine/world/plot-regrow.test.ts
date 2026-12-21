import { describe, expect, it } from 'vitest'
import { regrow } from '../../../src/engine/world/plot'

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
