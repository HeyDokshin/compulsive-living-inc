import { describe, expect, it } from 'vitest'
import { arrivals, pageCount, pageOf, priceOf, type CatalogDef } from '../../../src/plugins/administration/catalog'

const page = (more: Partial<CatalogDef> = {}): CatalogDef => ({
  id: 'administration:furniture',
  title: 'ad.catalog.furniture',
  tag: '#decor:pieces',
  exclude: [],
  counts: [-1, -1, 12, 24, 24],
  markup: 1.2,
  order: 10,
  ...more,
})
const pool = Array.from({ length: 60 }, (_, i) => `decor:thing_${String(i).padStart(2, '0')}`)

describe('a catalogue page', () => {
  it('is closed below its level, and has as many things as the level gives', () => {
    expect(pageCount(page(), 1)).toBeNull()
    expect(pageCount(page(), 2)).toBeNull()
    expect(pageCount(page(), 3)).toBe(12)
    expect(pageCount(page(), 4)).toBe(24)
    expect(pageCount(page({ counts: [-1, -1, -1, 0, 0] }), 4)).toBe(0)
    expect(pageCount(page(), 9)).toBe(24)
  })

  it('holds the same things every day on one island, different ones on another', () => {
    const a = pageOf(pool, 12, 7, 'administration:furniture')
    expect(a).toHaveLength(12)
    expect(new Set(a).size).toBe(12)
    expect(pageOf([...pool].reverse(), 12, 7, 'administration:furniture')).toEqual(a)
    expect(pageOf(pool, 12, 8, 'administration:furniture')).not.toEqual(a)
    expect(pageOf(pool, 12, 7, 'administration:special')).not.toEqual(a)
  })

  it('a bigger level adds to what was there', () => {
    expect(pageOf(pool, 24, 7, 'x').slice(0, 12)).toEqual(pageOf(pool, 12, 7, 'x'))
  })

  it('zero means everything; a short pool gives what there is', () => {
    expect(pageOf(pool, 0, 7, 'x')).toEqual([...pool].sort())
    expect(pageOf(pool.slice(0, 5), 12, 7, 'x')).toHaveLength(5)
  })

  it('prices by the markup, never free', () => {
    expect(priceOf(300, 1.2)).toBe(360)
    expect(priceOf(0, 1.2)).toBe(1)
  })
})

describe('orders', () => {
  it('come the morning after, not the day they were made', () => {
    const orders = [
      { item: 'a', day: 4 },
      { item: 'b', day: 5 },
    ]
    expect(arrivals(orders, 5)).toEqual({ come: [{ item: 'a', day: 4 }], wait: [{ item: 'b', day: 5 }] })
    expect(arrivals(orders, 6).come).toHaveLength(2)
    expect(arrivals(orders, 4).come).toHaveLength(0)
  })

  it('an order from a later day (the date was set back) comes the next morning, not when its day comes round again', () => {
    const { come, wait } = arrivals([{ item: 'a', day: 9 }], 3)
    expect({ come, wait }).toEqual({ come: [], wait: [{ item: 'a', day: 3 }] })
    expect(arrivals(wait, 4)).toEqual({ come: [{ item: 'a', day: 3 }], wait: [] })
  })
})
