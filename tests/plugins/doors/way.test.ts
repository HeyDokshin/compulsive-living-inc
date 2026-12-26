/** Where a door is, whichever way its house looks, and when shutters are shut. */
import { describe, expect, it } from 'vitest'
import { farFrom, shutAt, turnOf, wayOf } from '../../../src/plugins/doors/way'

const leaf = (from: number, to: number) => ({
  outline: [
    [from, 0],
    [to, 0],
    [to, 9],
    [from, 9],
  ] as Array<[number, number]>,
  hinge: [from, 0, 16] as const,
  open: [0, 1, 0] as const,
})

describe('the door', () => {
  it('is in the middle of its leaves, and lids are none', () => {
    const way = wayOf({ door: leaf(-4, 0), door2: leaf(0, 8), lid: leaf(20, 30) }, 0.125)!
    expect(way.leaves.map((l) => l.part)).toEqual(['door', 'door2'])
    expect([way.x, way.z]).toEqual([0.25, 2])
    expect(wayOf({ lid: leaf(0, 1) }, 1)).toBeNull()
    expect(wayOf(undefined, 1)).toBeNull()
  })
  it('turns with the house', () => {
    const way = wayOf({ door: leaf(-4, 4) }, 0.125)!
    expect(farFrom(way, { x: 10, z: 10, rotY: 0 }, 10, 12)).toBeCloseTo(0)
    expect(farFrom(way, { x: 10, z: 10, rotY: Math.PI / 2 }, 12, 10)).toBeCloseTo(0)
  })
})

describe('shutters', () => {
  const s = { from: 22, to: 6.5, spread: 1 }
  it('are shut from evening till morning', () => {
    expect([21.9, 22, 23.9, 0, 6.4, 6.5, 13].map((h) => shutAt(h, s, 0))).toEqual([false, true, true, true, true, false, false])
    expect(shutAt(22.4, s, 0.5)).toBe(false)
    expect(shutAt(6.9, s, 0.5)).toBe(true)
  })
  it('of two houses do not go at the same minute, but the same every evening', () => {
    expect(turnOf(10, 20)).toBe(turnOf(10, 20))
    expect(turnOf(10, 20)).not.toBeCloseTo(turnOf(31, 8))
  })
})
