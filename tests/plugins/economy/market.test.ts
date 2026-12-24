/** What the box pays for a kind of thing on a day: steady for the day and the island, within its swing. */
import { describe, expect, it } from 'vitest'
import { demand, formatDemand } from '../../../src/plugins/economy/market'

describe('market', () => {
  const fish = { id: 'economy:fish', amplitude: 0.35 }
  it('is deterministic, bounded and moves over the week', () => {
    expect(demand(42, 100, fish)).toBe(demand(42, 100, fish))
    const week = Array.from({ length: 14 }, (_, d) => demand(42, 100 + d, fish))
    // (within the kind's swing, rounded to 5%)
    for (const m of week) {
      expect(m).toBeGreaterThanOrEqual(1 - fish.amplitude)
      expect(m).toBeLessThanOrEqual(1 + fish.amplitude)
    }
    expect(new Set(week).size).toBeGreaterThan(3)
    const other = Array.from({ length: 14 }, (_, d) => demand(43, 100 + d, fish))
    expect(other).not.toEqual(week) // another island, other prices
  })

  it("writes the day's price as a share over or under the usual", () => {
    expect(formatDemand(1.3)).toBe('+30%')
    expect(formatDemand(0.85)).toBe('−15%')
    expect(formatDemand(1)).toBe('±0%')
  })
})
