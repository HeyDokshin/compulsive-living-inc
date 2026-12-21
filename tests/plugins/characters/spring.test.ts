import { describe, expect, it } from 'vitest'
import { angleDelta, stepSpring, type SpringState } from '../../../src/plugins/characters/spring'

describe('secondary spring physics (F16)', () => {
  it('converges smoothly toward a target without exploding on large dt', () => {
    const s: SpringState = { x: 0, v: 0 }
    for (let i = 0; i < 120; i++) stepSpring(s, 0.5, 45, 10, 1 / 60)
    expect(s.x).toBeCloseTo(0.5, 2)
    expect(Math.abs(s.v)).toBeLessThan(0.05)

    // Huge dt (tab switch) is clamped safely
    stepSpring(s, -0.5, 45, 10, 5.0, 0.8)
    expect(Math.abs(s.x)).toBeLessThanOrEqual(0.8)
    expect(Number.isFinite(s.x)).toBe(true)
  })

  it('computes shortest signed angle deltas across the PI wrap boundary', () => {
    expect(angleDelta(0, 0.5)).toBeCloseTo(0.5, 6)
    expect(angleDelta(Math.PI - 0.1, -Math.PI + 0.1)).toBeCloseTo(0.2, 6)
    expect(angleDelta(-Math.PI + 0.1, Math.PI - 0.1)).toBeCloseTo(-0.2, 6)
  })
})
