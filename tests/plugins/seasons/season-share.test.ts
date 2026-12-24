/** How much of each season a day is: the four share every day between them. */
import { describe, expect, it } from 'vitest'
import { seasonShare } from '../../../src/plugins/seasons/cover'

describe('the seasons', () => {
  it('share every day between them, without a jump', () => {
    const all = ['spring', 'summer', 'autumn', 'winter'] as const
    for (let m = 0; m < 12; m++) for (let d = 1; d <= 28; d++) expect(all.reduce((n, s) => n + seasonShare(s, m, d), 0)).toBeCloseTo(1)
    expect(seasonShare('summer', 6, 16)).toBe(1)
    expect(seasonShare('winter', 6, 16, true)).toBe(1)
    expect(Math.abs(seasonShare('autumn', 7, 31) - seasonShare('autumn', 8, 1))).toBeLessThan(0.05)
  })
})
