import { describe, expect, it } from 'vitest'
import { cellsOf, inCell, middles, overlap, rectAt, turnedSize } from '../../../src/plugins/decor/footprint'

const Q = Math.PI / 2

describe('the floor furniture takes', () => {
  it('turns with it', () => {
    expect(turnedSize([1, 2], 0)).toEqual([1, 2])
    expect(turnedSize([1, 2], Q)).toEqual([2, 1])
    expect(turnedSize([1, 2], -Q)).toEqual([2, 1])
    expect(turnedSize([1, 2], 2 * Q)).toEqual([1, 2])
  })
  it('reaches into two cells from the half cell, and only touches its neighbours', () => {
    const r = rectAt(4, 7.5, [1, 1], 0)
    expect(cellsOf(r)).toEqual([
      { x: 3, z: 7 },
      { x: 4, z: 7 },
    ])
    expect(overlap(r, rectAt(5, 7.5, [1, 1], 0))).toBe(false)
    expect(overlap(r, rectAt(4.5, 7.5, [1, 1], 0))).toBe(true)
    expect(inCell(r, 5, 7)).toBe(false)
  })
  it('a bed lies away from whoever puts it down', () => {
    expect(middles(3, 3, [1, 1], 0)).toEqual([{ x: 3.5, z: 3.5 }])
    expect(middles(3, 3, [1, 2], 0, 0, -1)[0]).toEqual({ x: 3.5, z: 3 })
    expect(middles(3, 3, [1, 2], 0, 0, 1)[0]).toEqual({ x: 3.5, z: 4 })
    const square = middles(3, 3, [2, 2], 0)
    expect(square.length).toBeGreaterThan(0)
    for (const m of square) expect(inCell(rectAt(m.x, m.z, [2, 2], 0), 3, 3)).toBe(true)
  })
})
