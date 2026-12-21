import { describe, expect, it } from 'vitest'
import { eat, runBoost, spend } from '../../../src/plugins/energy/meter'

describe('energy', () => {
  it('holds ten portions and no more', () => {
    const e = { eaten: 0 }
    const ate = Array.from({ length: 12 }, () => eat(e, 10))
    expect(ate.filter(Boolean)).toHaveLength(10)
    expect(e.eaten).toBe(10)
  })
  it('is spent only when there is enough of it', () => {
    const e = { eaten: 1 }
    expect(spend(e, 2)).toBe(false)
    expect(spend(e, 1)).toBe(true)
    expect(spend(e, 1)).toBe(false)
    expect(e.eaten).toBe(0)
  })
  it('makes one run faster by the portion', () => {
    expect(runBoost(0, 0.05)).toBe(1)
    expect(3.3 * runBoost(10, 0.05)).toBeCloseTo(4.95)
  })
})
