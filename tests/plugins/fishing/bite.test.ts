import { describe, expect, it } from 'vitest'
import { planBite, reelDoes } from '../../../src/plugins/fishing/bite'

describe('fishing bites', () => {
  it('plans nibbles before the bite within the rules', () => {
    const rules = { minNibbles: 1, maxNibbles: 3, gapMin: 0.5, gapMax: 1 }
    let seed = 1
    const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
    // the ends of the roll: the fewest nibbles at the shortest gaps, the most at the longest
    expect(planBite(rules, () => 0)).toEqual({ nibbles: [0.5], biteAt: 1 })
    const most = planBite(rules, () => 0.999999)
    expect(most.nibbles).toHaveLength(3)
    expect(most.biteAt).toBeCloseTo(4, 4)
    for (let i = 0; i < 50; i++) {
      const plan = planBite(rules, rand)
      expect(plan.nibbles.length).toBeGreaterThanOrEqual(1)
      expect(plan.nibbles.length).toBeLessThanOrEqual(3)
      const times = [...plan.nibbles, plan.biteAt]
      for (let k = 1; k < times.length; k++) {
        const gap = times[k]! - times[k - 1]!
        expect(gap).toBeGreaterThanOrEqual(0.5)
        expect(gap).toBeLessThanOrEqual(1)
      }
    }
  })

  it('never loses a fish: early waits, a bite is caught, no fish reels in', () => {
    expect(reelDoes(true, false)).toBe('wait')
    expect(reelDoes(true, true)).toBe('catch')
    expect(reelDoes(false, false)).toBe('in')
  })
})
