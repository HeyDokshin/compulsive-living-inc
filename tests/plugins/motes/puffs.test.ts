/** Summer fluff comes in puffs, a bunch of seeds at a time. */
import { describe, expect, it } from 'vitest'
import { inBunch, puff } from '../../../src/plugins/motes/puffs'

describe('puffs of fluff', () => {
  const rules = { every: 14, lasts: 7, calm: 0.15 }

  it('few seeds between them, many in them, none of it at a jerk', () => {
    let calm = 0
    let most = 0
    let step = 0
    let was = puff(0, rules)
    const n = 14 * 20 * 60
    for (let i = 0; i < n; i++) {
      const now = puff(i / 60, rules)
      step = Math.max(step, Math.abs(now - was))
      if (now === rules.calm) calm++
      most = Math.max(most, now)
      was = now
    }
    expect(calm / n).toBeCloseTo(0.5, 1)
    expect(most).toBeGreaterThan(0.9)
    expect(most).toBeLessThanOrEqual(1)
    expect(step).toBeLessThan(0.03)
  })

  it('every one has a puff, at its own moment', () => {
    const peaks = Array.from({ length: 8 }, (_, k) => {
      let best = 0
      for (let i = 0; i < 1400; i++) if (puff(k * 14 + i / 100, rules) > puff(k * 14 + best / 100, rules)) best = i
      return best
    })
    expect(new Set(peaks).size).toBeGreaterThan(5)
  })

  it('a bunch keeps together', () => {
    const at = new Float32Array(60 * 3)
    for (let i = 0; i < 60; i++) inBunch(i, 60, 5, 0.15, at, i * 3)
    const apart = (a: number, b: number) => Math.min(Math.abs(a - b), 1 - Math.abs(a - b))
    for (let i = 0; i < 60; i++)
      for (let j = Math.floor(i / 12) * 12; j < i; j++) {
        expect(apart(at[i * 3]!, at[j * 3]!)).toBeLessThanOrEqual(0.3001)
        expect(apart(at[i * 3 + 2]!, at[j * 3 + 2]!)).toBeLessThanOrEqual(0.3001)
      }
    for (const v of at) expect(v >= 0 && v < 1).toBe(true)
  })
})
