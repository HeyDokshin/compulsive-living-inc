import { describe, expect, it } from 'vitest'
import { funded, give, left, loadOffice, nextLevel, noFund, payable, type LevelDef } from '../../../src/plugins/administration/logic'

const level = (n: number, more: Partial<LevelDef> = {}): LevelDef => ({
  id: `administration:level_${n}`,
  level: n,
  bells: 1000,
  items: [{ item: 'core:wood', count: 10 }],
  soon: false,
  ...more,
})
const levels = [level(2), level(3), level(4, { soon: true }), level(5, { soon: true })]

describe('the office’s levels', () => {
  it('go one after another', () => {
    expect(nextLevel(levels, 1)?.level).toBe(2)
    expect(nextLevel(levels, 2)?.level).toBe(3)
    expect(nextLevel(levels, 5)).toBeNull()
    expect(nextLevel([level(3)], 1)).toBeNull()
  })

  it('what is left to bring is the requirement less what was brought', () => {
    const fund = { bells: 400, items: { 'core:wood': 4 } }
    expect(left(level(2), fund)).toEqual({ bells: 600, items: [{ item: 'core:wood', count: 6 }] })
    expect(left(level(2), noFund())).toEqual({ bells: 1000, items: [{ item: 'core:wood', count: 10 }] })
  })

  it('takes whistles and things in parts, never more than is wanted', () => {
    const a = give(level(2), noFund(), { bells: 700 })
    expect(a.took).toBe(700)
    const b = give(level(2), a.fund, { bells: 700 })
    expect(b.took).toBe(300)
    expect(b.fund.bells).toBe(1000)
    const c = give(level(2), b.fund, { item: 'core:wood', count: 25 })
    expect(c.took).toBe(10)
    expect(funded(level(2), b.fund)).toBe(false)
    expect(funded(level(2), c.fund)).toBe(true)
  })

  it('takes nothing that is not wanted, and nothing for a level not built yet', () => {
    expect(give(level(2), noFund(), { item: 'core:stone', count: 5 }).took).toBe(0)
    expect(give(level(4, { soon: true }), noFund(), { bells: 500 }).took).toBe(0)
    expect(funded(level(4, { soon: true, bells: 0, items: [] }), noFund())).toBe(false)
  })

  it('a fund is never changed in place', () => {
    const fund = noFund()
    give(level(2), fund, { bells: 100 })
    expect(fund).toEqual(noFund())
  })
})

describe('the office as saved', () => {
  it('opens from nothing and from broken data as a first-level office', () => {
    expect(loadOffice(undefined)).toEqual({ level: 1, fund: noFund(), marker: null, orders: [], shovel: false, computer: false })
    expect(loadOffice({ level: 'x', fund: { bells: -5, items: { a: 'b' } }, marker: 7, orders: 'no' })).toEqual({
      level: 1,
      fund: noFund(),
      marker: null,
      orders: [],
      shovel: false,
      computer: false,
    })
  })
  it('keeps what it has', () => {
    const saved = {
      level: 3,
      fund: { bells: 300, items: { 'core:wood': 2 } },
      marker: 'villagers:rue',
      orders: [{ item: 'decor:bench_white', day: 4 }],
      shovel: true,
      computer: true,
    }
    expect(loadOffice(JSON.parse(JSON.stringify(saved)))).toEqual(saved)
  })
  it('drops orders that are not orders, keeping the rest', () => {
    const got = loadOffice({ level: 3, fund: noFund(), marker: null, orders: [{ item: 'a', day: 2 }, { item: 5, day: 2 }, null, { item: 'b' }], shovel: 1 })
    expect(got.orders).toEqual([{ item: 'a', day: 2 }])
    expect(got.shovel).toBe(false)
    expect(got.level).toBe(3)
  })
})

describe('a price in whistles and things', () => {
  const cost = { bells: 500, items: [{ item: 'core:wood', count: 3 }] }
  const has = (n: number) => (item: string) => (item === 'core:wood' ? n : 0)
  it('is paid only when there is all of it', () => {
    expect(payable(cost, 500, has(3))).toBe('ok')
    expect(payable(cost, 499, has(3))).toBe('poor')
    expect(payable(cost, 500, has(2))).toBe('short')
    expect(payable({ bells: 0, items: [] }, 0, has(0))).toBe('ok')
  })
})
