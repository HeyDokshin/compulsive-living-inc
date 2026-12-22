import { describe, expect, it } from 'vitest'
import { mistPools, poolsNow } from '../../../src/plugins/weather/pools'

const W = 32
const RULES = { around: 4, hollow: 2, shore: 4, forest: 3, trees: 6 }
function island(height: (x: number, z: number) => number, water = (_x: number, _z: number) => false, tree = (_x: number, _z: number) => false) {
  const land = new Int16Array(W * W)
  const wet = new Uint8Array(W * W)
  const trees = new Uint8Array(W * W)
  for (let z = 0; z < W; z++)
    for (let x = 0; x < W; x++) {
      land[x + z * W] = height(x, z)
      wet[x + z * W] = water(x, z) ? 1 : 0
      trees[x + z * W] = tree(x, z) ? 1 : 0
    }
  const out = new Uint8Array(W * W)
  mistPools(out, W, W, land, wet, trees, RULES)
  return (x: number, z: number) => out[x + z * W]! / 255
}

describe('where mist pools at night', () => {
  it('in a hollow, not on the rise around it', () => {
    const at = island((x, z) => (Math.hypot(x - 16, z - 16) < 3 ? 4 : 7))
    expect(at(16, 16)).toBeGreaterThan(0.8)
    expect(at(16, 23)).toBeLessThan(0.1)
  })
  it('on flat open ground there is none', () => {
    const at = island(() => 5)
    expect(at(10, 10)).toBe(0)
  })
  it('over water and by it, less the further from it', () => {
    const at = island(
      () => 5,
      (x) => x < 6,
    )
    expect(at(3, 10)).toBeGreaterThan(0.8)
    expect(at(7, 10)).toBeGreaterThan(at(9, 10))
    expect(at(20, 10)).toBe(0)
  })
  it('in a wood, more where the trees stand close', () => {
    const at = island(
      () => 5,
      () => false,
      (x, z) => x > 16 && (x + z) % 2 === 0,
    )
    expect(at(24, 16)).toBeGreaterThan(0.3)
    expect(at(4, 16)).toBe(0)
  })
})

describe('when mist pools', () => {
  const WHEN = { gather: 20, full: 23, lift: 7, gone: 9.5, calm: 0.5 }
  it('gathers in the evening, lies all night, lifts after sunrise', () => {
    expect(poolsNow(14, 0, 0, WHEN)).toBe(0)
    expect(poolsNow(21.5, 0, 0, WHEN)).toBeGreaterThan(0)
    expect(poolsNow(21.5, 0, 0, WHEN)).toBeLessThan(1)
    expect(poolsNow(2, 0, 0, WHEN)).toBe(1)
    expect(poolsNow(8, 0, 0, WHEN)).toBeLessThan(1)
    expect(poolsNow(8, 0, 0, WHEN)).toBeGreaterThan(0)
    expect(poolsNow(10, 0, 0, WHEN)).toBe(0)
  })
  it('the wind and the rain blow it away', () => {
    expect(poolsNow(2, 0.6, 0, WHEN)).toBe(0)
    expect(poolsNow(2, 0.25, 0, WHEN)).toBeLessThan(1)
    expect(poolsNow(2, 0, 1, WHEN)).toBe(0)
  })
})
