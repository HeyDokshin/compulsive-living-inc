import { describe, expect, it } from 'vitest'
import { setLocale } from '../../../src/engine/i18n/i18n'
import '../../../src/plugins/collection'
import {
  describeHours,
  describeMonths,
  habitatTag,
  hourOk,
  isAvailable,
  monthOk,
  pickByRarity,
  type Habitat,
} from '../../../src/plugins/collection/availability'

const habitat = (h: Partial<Habitat>): Habitat => ({ place: ['river'], months: [], weather: 'any', rarity: 1, ...h })
const cond = { month: 10, hour: 12, raining: false, hemisphere: 'north' as const } // November, noon

describe('species availability', () => {
  it('checks months per hemisphere', () => {
    expect(monthOk([], 3, 'north')).toBe(true)
    expect(monthOk([11, 12], 10, 'north')).toBe(true) // November
    expect(monthOk([11, 12], 10, 'south')).toBe(false) // November in the south is May
    expect(monthOk([5], 10, 'south')).toBe(true)
  })

  it('checks hours, wrapping over midnight', () => {
    expect(hourOk(undefined, 3)).toBe(true)
    expect(hourOk([9, 16], 15.9)).toBe(true)
    expect(hourOk([9, 16], 16)).toBe(false)
    expect(hourOk([19, 4], 23)).toBe(true)
    expect(hourOk([19, 4], 2)).toBe(true)
    expect(hourOk([19, 4], 12)).toBe(false)
    expect(hourOk([16, 24], 23.5)).toBe(true)
  })

  it('combines place, weather and time', () => {
    expect(isAvailable(habitat({}), cond, 'river')).toBe(true)
    expect(isAvailable(habitat({}), cond, 'sea')).toBe(false)
    expect(isAvailable(habitat({ weather: 'rain' }), cond)).toBe(false)
    expect(isAvailable(habitat({ weather: 'rain' }), { ...cond, raining: true })).toBe(true)
    expect(isAvailable(habitat({ weather: 'dry' }), { ...cond, raining: true })).toBe(false)
    expect(isAvailable(habitat({ months: [7, 8] }), cond)).toBe(false)
  })

  it('picks by rarity weight', () => {
    const list = [
      { id: 'common', rarity: 1 },
      { id: 'rare', rarity: 5 },
    ]
    let seed = 1
    const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
    const counts: Record<string, number> = { common: 0, rare: 0 }
    for (let i = 0; i < 2000; i++) counts[pickByRarity(list, [10, 6, 3, 1.4, 0.5], rand)!.id]!++
    expect(counts.common! / 2000).toBeGreaterThan(0.9)
    expect(counts.rare).toBeGreaterThan(0)
    expect(pickByRarity([], [1], rand)).toBeUndefined()
  })

  it('a species is met more often in a place it likes, and still elsewhere', () => {
    const list = [
      { id: 'here', rarity: 1 },
      { id: 'anywhere', rarity: 1 },
    ]
    let n = 0
    const rand = () => (n++ % 1000) / 1000
    const met = (liking?: (s: { id: string }) => number) => {
      let here = 0
      for (let i = 0; i < 1000; i++) if (pickByRarity(list, [10], rand, liking)!.id === 'here') here++
      return here
    }
    expect(met()).toBe(500)
    expect(met((s) => (s.id === 'here' ? 4 : 1))).toBe(800)
  })

  it('rarity only makes a species come less often: it is there at every hour, month and weather its neighbour is (HEY-44)', () => {
    const where = { months: [3, 4, 5], hours: [16, 9] as [number, number], weather: 'rain' as const }
    for (const hemisphere of ['north', 'south'] as const)
      for (let month = 0; month < 12; month++)
        for (let hour = 0; hour < 24; hour++)
          for (const raining of [false, true]) {
            const now = { month, hour, raining, hemisphere }
            const common = isAvailable(habitat({ ...where, rarity: 1 }), now, 'river')
            for (let rarity = 2; rarity <= 5; rarity++) expect(isAvailable(habitat({ ...where, rarity }), now, 'river')).toBe(common)
          }
    // the same water, the same hours: how often each comes follows the weights alone
    const list = [1, 2, 3, 4, 5].map((rarity) => ({ id: `r${rarity}`, rarity }))
    const weights = [10, 6, 3, 1.4, 0.5]
    let seed = 7
    const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
    const counts = [0, 0, 0, 0, 0]
    const rolls = 20000
    for (let i = 0; i < rolls; i++) counts[pickByRarity(list, weights, rand)!.rarity - 1]!++
    const total = weights.reduce((a, b) => a + b, 0)
    weights.forEach((w, i) => expect(counts[i]! / rolls).toBeCloseTo(w / total, 1))
    expect(counts.every((n) => n > 0)).toBe(true)
  })

  it('describes seasons and hours for the encyclopedia', () => {
    expect(describeMonths([])).toBe('круглый год')
    expect(describeMonths([9, 10, 11, 12])).toBe('сен–дек')
    expect(describeMonths([11, 12, 1, 2])).toBe('ноя–фев')
    expect(describeMonths([3, 4, 5, 6, 9, 10])).toBe('мар–июн, сен–окт')
    expect(describeHours([19, 4])).toBe('19:00–04:00')
    expect(describeHours(undefined)).toBe('весь день')
  })

  it('describes them in English in the English game', () => {
    setLocale('en')
    expect([[], [9, 10, 11, 12], [3, 4, 5, 6, 9, 10], [1, 2, 7, 8]].map(describeMonths)).toEqual([
      'all year',
      'Sep–Dec',
      'Mar–Jun, Sep–Oct',
      'Jan–Feb, Jul–Aug',
    ])
    expect(describeHours(undefined)).toBe('all day')
  })
})

describe('habitat tags', () => {
  it('stay a namespace and a name for a place of another pack', () => {
    expect(habitatTag('collection:fish', 'sea')).toBe('collection:fish_sea')
    expect(habitatTag('collection:fish', 'expeditions:caves')).toBe('collection:fish_expeditions_caves')
  })
})
