import { describe, expect, it } from 'vitest'
import { dripRate } from '../../../src/plugins/weather/drip'

describe('drops under the crowns', () => {
  it('fall after the rain, by how wet the shelter still is', () => {
    expect(dripRate(1, 0, 1, 0.5)).toBeCloseTo(0.5)
    expect(dripRate(0.4, 0, 1, 0.5)).toBeCloseTo(0.2)
    expect(dripRate(0, 0, 1, 0.5)).toBe(0)
  })
  it('not while it rains, and not indoors', () => {
    expect(dripRate(1, 0.2, 1, 0.5)).toBe(0)
    expect(dripRate(1, 1.7, 1, 0.5)).toBe(0)
    expect(dripRate(1, 0.1, 1, 0.5)).toBeCloseTo(0.25)
    expect(dripRate(1, 0, 0, 0.5)).toBe(0)
  })
  it('fewer onto fresh snow, none once it lies thick', () => {
    expect(dripRate(1, 0, 1, 0.5, 0.5)).toBeCloseTo(0.25)
    expect(dripRate(1, 0, 1, 0.5, 1)).toBe(0)
  })
})
