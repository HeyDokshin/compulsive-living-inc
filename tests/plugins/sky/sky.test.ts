import { describe, expect, it } from 'vitest'
import { callRate } from '../../../src/plugins/ambience/calls'
import { seasonShare } from '../../../src/plugins/seasons/cover'
import { darkness, goldenAt, nightOf, pickGlow, roll, showerOn } from '../../../src/plugins/sky/events'

describe('the sky', () => {
  it('is the same for the same island and date', () => {
    expect(roll(7, 100, 1)).toBe(roll(7, 100, 1))
    expect(roll(7, 100, 1)).not.toBe(roll(8, 100, 1))
    const seen = new Set(Array.from({ length: 60 }, (_, d) => pickGlow(7, d, 1, 4)))
    expect([...seen].sort()).toEqual([0, 1, 2, 3])
  })
  it('lets a night last past midnight', () => {
    expect([nightOf(50, 23), nightOf(51, 2), nightOf(51, 20)]).toEqual([50, 50, 51])
    expect([darkness(12, 20, 5), darkness(22, 20, 5), darkness(0, 20, 5), darkness(3, 20, 5), darkness(6, 20, 5)]).toEqual([0, 1, 1, 1, 0])
    expect(darkness(20.5, 20, 5)).toBeCloseTo(0.5)
  })
  it('has showers on their dates, over the new year too', () => {
    const list = [
      { id: 'a', from: [8, 10] as [number, number], to: [8, 14] as [number, number], rate: 9 },
      { id: 'b', from: [12, 30] as [number, number], to: [1, 2] as [number, number], rate: 5 },
    ]
    expect([showerOn(list, 8, 12)?.id, showerOn(list, 8, 15), showerOn(list, 12, 31)?.id, showerOn(list, 1, 1)?.id]).toEqual(['a', undefined, 'b', 'b'])
  })
  it('glows round dawn and dusk only', () => {
    expect([goldenAt(18, 18, 2), goldenAt(16, 18, 2), goldenAt(12, 18, 2)]).toEqual([1, 0, 0])
    expect(goldenAt(17, 18, 2)).toBeGreaterThan(goldenAt(16.5, 18, 2))
  })
})

describe('the seasons', () => {
  it('share every day between them, without a jump', () => {
    const all = ['spring', 'summer', 'autumn', 'winter'] as const
    for (let m = 0; m < 12; m++) for (let d = 1; d <= 28; d++) expect(all.reduce((n, s) => n + seasonShare(s, m, d), 0)).toBeCloseTo(1)
    expect(seasonShare('summer', 6, 16)).toBe(1)
    expect(seasonShare('winter', 6, 16, true)).toBe(1)
    expect(Math.abs(seasonShare('autumn', 7, 31) - seasonShare('autumn', 8, 1))).toBeLessThan(0.05)
  })
  it('have voices of their own', () => {
    const cricket = { hours: [19.5, 5.5] as [number, number], seasons: { summer: 1 }, dry: true }
    expect(callRate(cricket, 'summer', 23, true)).toBe(1)
    expect(callRate(cricket, 'summer', 3, true)).toBe(1)
    expect([callRate(cricket, 'winter', 23, true), callRate(cricket, 'summer', 12, true), callRate(cricket, 'summer', 23, false)]).toEqual([0, 0, 0])
  })
})
