import { describe, expect, it } from 'vitest'
import { longerAt } from '../../../src/engine/models/MeshLibrary'
import { Walking, type Box, type WalkGround } from '../../../src/engine/world/land/walk'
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
    for (const m of middles(3, 3, [2, 2], 0)) expect(inCell(rectAt(m.x, m.z, [2, 2], 0), 3, 3)).toBe(true)
  })
})

describe('walking by furniture on the half cell', () => {
  const part: Box = { x0: 5.5, z0: 5, x1: 6, z1: 6 }
  const ground: WalkGround = { top: () => 1, thing: (x, z) => (x === 5 && z === 5 ? 0 : -1), part: () => part }
  it('goes through the free half of its cell, not through it', () => {
    const w = new Walking(ground, { radius: 0.3, step: 1, drop: 1 })
    const by = { x: 5.1, y: 1, z: 3 }
    w.move(by, 0, 4)
    expect(by.z).toBeCloseTo(7)
    const at = { x: 3, y: 1, z: 5.5 }
    w.move(at, 4, 0)
    expect(at.x).toBeCloseTo(5.2, 1)
  })
})

describe('a thing drawn longer', () => {
  it('keeps its ends and draws out the middle', () => {
    const part = { from: 0.25, to: 0.75, by: 3 }
    expect([0, 1, 2, 3, 4].map((z) => longerAt(z, 0, 4, part))).toEqual([0, 1, 4, 7, 8])
  })
})
