import { describe, expect, it } from 'vitest'
import { daySeed, mulberry32, seededRandom } from '../../../src/engine/util/random'

describe('steady random numbers', () => {
  it('the row for a seed never changes: islands made with it stay the same', () => {
    const r = seededRandom(0x5eed)
    expect([r(), r(), r()].map((v) => Math.round(v * 2 ** 32))).toEqual([2808820584, 2021916583, 3931011290])
    // a seed is taken as 32 bits, whatever its sign
    expect(seededRandom(-1)()).toBe(seededRandom(0xffffffff)())
  })

  it('stays in [0, 1) and differs by seed and by day', () => {
    const r = seededRandom(7)
    for (let i = 0; i < 1000; i++) {
      const v = r()
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThan(1)
    }
    expect(seededRandom(1)()).not.toBe(seededRandom(2)())
    expect(daySeed(42, 3)).not.toBe(daySeed(42, 4))
    expect(daySeed(42, 3)).toBe(daySeed(42, 3))
    expect(daySeed(42, 3)).toBeGreaterThanOrEqual(0)
  })

  it('the island’s own generator is as steady', () => {
    const r = mulberry32(1)
    expect([r(), r()].map((v) => Math.round(v * 2 ** 32))).toEqual([2693262067, 11749833])
  })
})
