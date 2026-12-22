import { describe, expect, it } from 'vitest'
import { driftMap } from '../../../src/plugins/drifts/drift'

const W = 20
const flat = () => 5
/** A rock at (10, 10); the wind blows to +x. */
const rock = (x: number, z: number) => x === 10 && z === 10
const map = (blocked = rock, height: (x: number, z: number) => number = flat, wind: [number, number] = [1, 0]) => {
  const out = new Uint8Array(W * W)
  driftMap(out, W, W, blocked, height, wind, { reach: 3, spread: 0 })
  return (x: number, z: number) => out[x + z * W]!
}

describe('leaves blown against what stands in the way', () => {
  it('pile up on the side the wind comes from, thickest against it', () => {
    const at = map()
    expect(at(9, 10)).toBeGreaterThan(200)
    expect(at(8, 10)).toBeGreaterThan(0)
    expect(at(8, 10)).toBeLessThan(at(9, 10))
    expect(at(6, 10)).toBe(0)
  })
  it('not behind it, nor off to the side, nor under it', () => {
    const at = map()
    expect(at(11, 10)).toBe(0)
    expect(at(9, 13)).toBe(0)
    expect(at(10, 10)).toBe(0)
  })
  it('follow the wind round', () => {
    const at = map(rock, flat, [0, -1])
    expect(at(10, 11)).toBeGreaterThan(200)
    expect(at(9, 10)).toBe(0)
  })
  it('gather at the foot of a step up, not at the top of one going down', () => {
    const terrace = (x: number) => (x >= 12 ? 6 : 5)
    const at = map(() => false, terrace)
    expect(at(11, 4)).toBeGreaterThan(200)
    const down = map(() => false, terrace, [-1, 0])
    expect(down(12, 4)).toBe(0)
  })
  it('a slanting wind still lays a pile, not a thin line', () => {
    const l = Math.hypot(0.93, 0.37)
    const out = new Uint8Array(W * W)
    driftMap(out, W, W, rock, flat, [0.93 / l, 0.37 / l], { reach: 3, spread: 0 })
    expect(out.filter((v) => v > 0).length).toBeGreaterThanOrEqual(7)
    expect(out[9 + 10 * W]).toBeGreaterThan(200)
  })
  it('with spread, the edge of a pile is soft', () => {
    const out = new Uint8Array(W * W)
    driftMap(out, W, W, rock, flat, [1, 0], { reach: 3, spread: 1 })
    expect(out[9 + 11 * W]).toBeGreaterThan(0)
    expect(out[9 + 11 * W]).toBeLessThan(out[9 + 10 * W]!)
  })
})
