/** The day's rolls: a number for an island, a date and a name, the same whenever it is asked. */
import { expect, it } from 'vitest'
import { hash01 } from '../../../src/engine/util/daily'

it('rolls fairly: chances are between 0 and 1, all over', () => {
  const rolls = Array.from({ length: 2000 }, (_, d) => hash01(12345, 20400 + d, 'v:x:ask', 0))
  expect(rolls.every((r) => r >= 0 && r < 1)).toBe(true)
  for (let k = 0; k < 4; k++) {
    const share = rolls.filter((r) => Math.floor(r * 4) === k).length / rolls.length
    expect(share).toBeGreaterThan(0.2)
    expect(share).toBeLessThan(0.3)
  }
})
