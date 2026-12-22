import { describe, expect, it } from 'vitest'
import { dampness, mossOn } from '../../../src/plugins/boulders/moss'

const MOSS = { amount: 0.5, dry: 0.25, lit: 0.8, reach: 4 }
/** A face of a rock: which way it looks (x, y, z), with the midday sun from the south (+z). */
const face = (x: number, y: number, z: number, damp: number) => mossOn(x, y, z, [0, 1], damp, 1, MOSS)

describe('moss on rocks', () => {
  it('grows on the shaded side and not on the sunlit one', () => {
    expect(face(0, 0, -1, 1)).toBeGreaterThan(0.3)
    expect(face(0, 0, 1, 1)).toBeLessThan(face(0, 0, -1, 1) * 0.3)
  })
  it('grows thick by water and thin on a dry rock', () => {
    expect(face(0, 1, 0, 1)).toBeGreaterThan(face(0, 1, 0, 0) * 2.5)
    // a dry rock in the sun has hardly any
    expect(face(0, 0, 1, 0)).toBeLessThan(0.05)
  })
  it('never covers the underside', () => {
    expect(face(0, -1, 0, 1)).toBe(0)
  })
  it('a rock is damp near water, less so further off, dry beyond reach', () => {
    const water = (x: number, z: number) => (x === 10 && z === 10 ? 3 : 0)
    expect(dampness(10.5, 11.5, water, 4)).toBeGreaterThan(0.6)
    expect(dampness(13.5, 10.5, water, 4)).toBeLessThan(dampness(10.5, 11.5, water, 4))
    expect(dampness(20.5, 20.5, water, 4)).toBe(0)
  })
})
