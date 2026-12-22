import { describe, expect, it } from 'vitest'
import { afterHarvest, daysToRipe, growDay, harvestYield, isRipe, moist, ripeStage, type CropRule, type Plot } from '../../../src/plugins/farm/growth'

const tomato: CropRule = { seasons: ['summer'], stageDays: [1, 2, 2], thirst: 0, regrow: 2 }
const potato: CropRule = { seasons: ['spring', 'summer'], stageDays: [2, 2, 2], thirst: 2 }
const dry = () => false

describe('crop growth', () => {
  it('grows only on watered days in its season', () => {
    const p: Plot = { stage: 0, days: 0, watered: -1 }
    expect(growDay(tomato, p, 5, 'summer', dry)).toBe(false)
    p.watered = 5
    expect(growDay(tomato, p, 5, 'spring', dry)).toBe(false)
    expect(growDay(tomato, p, 5, 'summer', dry)).toBe(true)
    expect(p).toMatchObject({ stage: 1, days: 0, watered: 5 })
  })

  it('takes rain for water and waits through dry days without withering', () => {
    const p: Plot = { stage: 1, days: 1, watered: -1 }
    expect(growDay(tomato, p, 9, 'summer', (d) => d === 9)).toBe(true)
    expect(p.stage).toBe(2)
    expect(growDay(tomato, p, 10, 'summer', dry)).toBe(false)
    expect(p.stage).toBe(2)
  })

  it('a thirsty-proof crop keeps growing a few days after water', () => {
    const p: Plot = { stage: 0, days: 0, watered: 3 }
    expect(moist(potato, p, 5, dry)).toBe(true)
    expect(moist(potato, p, 6, dry)).toBe(false)
  })

  it('counts no day twice, also after a harvest', () => {
    const p: Plot = { stage: 2, days: 1, watered: 5 }
    expect(growDay(tomato, p, 5, 'summer', dry)).toBe(true)
    const again = afterHarvest(tomato, p)!
    expect(growDay(tomato, again, 5, 'summer', dry)).toBe(false)
    again.watered = 6
    expect(growDay(tomato, again, 6, 'summer', dry)).toBe(true)
  })

  it('counts the days left and stops at ripe', () => {
    const p: Plot = { stage: 0, days: 0, watered: 0 }
    expect(daysToRipe(tomato, p)).toBe(5)
    let day = 0
    while (!isRipe(tomato, p) && day < 20) {
      p.watered = day
      growDay(tomato, p, day++, 'summer', dry)
    }
    expect(day).toBe(5)
    expect(growDay(tomato, p, day, 'summer', () => true)).toBe(false)
  })

  it('regrows or is gone after a harvest', () => {
    expect(afterHarvest(tomato, { stage: 3, days: 0, watered: 4 })).toEqual({ stage: 2, days: 0, watered: 4 })
    expect(afterHarvest(potato, { stage: 3, days: 0, watered: 4 })).toBeNull()
  })

  it('yields the same for the same place and day, within range', () => {
    const a = harvestYield([2, 4], 10, 12, 30)
    expect(harvestYield([2, 4], 10, 12, 30)).toBe(a)
    for (let d = 0; d < 50; d++) {
      const n = harvestYield([2, 4], d, 3, d)
      expect(n).toBeGreaterThanOrEqual(2)
      expect(n).toBeLessThanOrEqual(4)
    }
    expect(harvestYield([1, 1], 1, 2, 3)).toBe(1)
  })
})

it('grows sheltered crops out of season, still needs water and retains shelter after picking', () => {
  const p: Plot = { stage: 0, days: 0, watered: -1, sheltered: true }
  expect(growDay(tomato, p, 10, 'winter', dry)).toBe(false)
  expect(growDay(tomato, p, 10, 'winter', () => true)).toBe(false)
  p.watered = 10
  expect(growDay(tomato, p, 10, 'winter', dry)).toBe(true)
  expect(afterHarvest(tomato, { ...p, stage: ripeStage(tomato) })).toMatchObject({ stage: 2, sheltered: true })
})

it('a crop goes through as many stages as it names, and a rule of its own may overrule the usual one', () => {
  const slow: CropRule = { seasons: ['summer'], stageDays: [1, 1, 1, 1, 1], thirst: 0, regrow: 3 }
  const p: Plot = { stage: 0, days: 0, watered: -1 }
  expect(ripeStage(slow)).toBe(5)
  // dry and out of season, but its own rule says the day counts
  for (let day = 0; day < 5; day++)
    expect(
      growDay(
        slow,
        p,
        day,
        'winter',
        () => false,
        () => true,
      ),
    ).toBe(true)
  expect(isRipe(slow, p)).toBe(true)
  expect(daysToRipe(slow, { stage: 2, days: 0, watered: 0 })).toBe(3)
  expect(afterHarvest(slow, p)).toMatchObject({ stage: 3, days: 0 })
  // and a good day by the usual rule that its own rule refuses
  const q: Plot = { stage: 0, days: 0, watered: 7 }
  expect(
    growDay(
      slow,
      q,
      7,
      'summer',
      () => true,
      () => false,
    ),
  ).toBe(false)
  expect(growDay(slow, q, 7, 'summer', () => true)).toBe(true)
})
