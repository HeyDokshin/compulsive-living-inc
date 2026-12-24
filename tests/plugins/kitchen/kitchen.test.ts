import { describe, expect, it } from 'vitest'
import { setLocale, t } from '../../../src/engine/i18n/i18n'
import '../../../src/plugins/farm/strings'
import '../../../src/plugins/kitchen/strings'
import { fillOrder, loadKitchen, nextToLearn, openErrands, orderDone, orderLeft, take, tastingPick } from '../../../src/plugins/kitchen/book'
import type { HasTag } from '../../../src/engine/items/recipes'
import { repoJson5 } from '../../helpers/content'

const tags: Record<string, string[]> = {
  'kitchen:soup': ['kitchen:dishes', 'kitchen:autumn'],
  'kitchen:pie': ['kitchen:dishes', 'kitchen:autumn'],
  'kitchen:tea': ['kitchen:drinks', 'kitchen:autumn'],
  'farm:pumpkin': ['farm:crops'],
}
const hasTag: HasTag = (id, tag) => !!tags[id]?.includes(tag.replace('#', ''))

describe('kitchen book', () => {
  it('opens errands a few at a time, in order', () => {
    const all = [
      { id: 'b', order: 2 },
      { id: 'a', order: 1 },
      { id: 'c', order: 3 },
    ]
    expect(openErrands(all, [], 2).map((e) => e.id)).toEqual(['a', 'b'])
    expect(openErrands(all, ['a'], 2).map((e) => e.id)).toEqual(['b', 'c'])
    expect(openErrands(all, ['a', 'b', 'c'], 2)).toEqual([])
  })

  it('learns the next recipe of a way', () => {
    const all = [
      { id: 'x', learn: 'start' as const },
      { id: 'y', learn: 'villager' as const },
      { id: 'z', learn: 'villager' as const },
    ]
    expect(nextToLearn(all, [], 'villager')?.id).toBe('y')
    expect(nextToLearn(all, ['y'], 'villager')?.id).toBe('z')
    expect(nextToLearn(all, ['y', 'z'], 'villager')).toBeNull()
  })

  it('takes a want by tag or item, or nothing when short', () => {
    const pocket = new Map([
      ['farm:pumpkin', 3],
      ['kitchen:soup', 1],
    ])
    expect(take({ tag: '#farm:crops', count: 2 }, pocket, hasTag)).toEqual([['farm:pumpkin', 2]])
    expect(take({ item: 'kitchen:soup', count: 2 }, pocket, hasTag)).toBeNull()
  })

  it('a tasting takes different kinds, one of each', () => {
    const pocket = new Map([
      ['kitchen:soup', 1],
      ['kitchen:pie', 3],
      ['kitchen:tea', 2],
    ])
    expect(tastingPick('#kitchen:autumn', 3, pocket, hasTag)).toEqual(['kitchen:pie', 'kitchen:tea', 'kitchen:soup'])
    expect(tastingPick('#kitchen:autumn', 2, pocket, hasTag)).toEqual(['kitchen:pie', 'kitchen:tea'])
    expect(tastingPick('#kitchen:dishes', 3, pocket, hasTag)).toBeNull()
  })

  it('fills a season order bit by bit', () => {
    const lines = [
      { item: 'kitchen:soup', count: 2 },
      { item: 'kitchen:pie', count: 1 },
    ]
    const got: number[] = []
    expect(fillOrder(lines, got, new Map([['kitchen:soup', 1]]))).toEqual([1, 0])
    expect(orderLeft(lines, got)).toEqual([1, 1])
    expect(orderDone(lines, got)).toBe(false)
    fillOrder(
      lines,
      got,
      new Map([
        ['kitchen:soup', 5],
        ['kitchen:pie', 5],
      ]),
    )
    expect(got).toEqual([2, 1])
    expect(orderDone(lines, got)).toBe(true)
  })

  it('loads older or partial state', () => {
    expect(loadKitchen({ known: ['a'] })).toEqual({ known: ['a'], errands: [], tastings: [], orders: {}, cooked: 0 })
  })
})

describe('kitchen and garden texts', () => {
  const read = (f: string) => repoJson5<{ entries: Array<Record<string, unknown>> }>(f).entries
  /** The cookbook as it was planned: so many dishes, so many of them learnt away from the errands. */
  const DISHES = 24
  const LEARNT_ELSEWHERE = 8
  const dishes = read('content/kitchen/kitchen.dishes.json5')
  const crops = read('content/farm/farm.crops.json5')

  it('has every name and errand, tasting and season text in Russian and in English', () => {
    const keys = [
      ...dishes.map((d) => `kitchen.d.${String(d.short)}`),
      ...crops.map((c) => `farm.c.${String(c.short)}`),
      ...read('content/kitchen/kitchen.errands.json5').map((e) => `kitchen.${String(e.id).split(':')[1]}`),
      ...read('content/kitchen/kitchen.tastings.json5').flatMap((e) => [
        `kitchen.${String(e.id).split(':')[1]}`,
        `kitchen.${String(e.id).split(':')[1]}.about`,
      ]),
      ...read('content/kitchen/kitchen.orders.json5').map((o) => `kitchen.o.${String(o.season)}`),
    ]
    try {
      setLocale('ru')
      for (const k of keys) expect(t(k), k).not.toBe(k)
      setLocale('en')
      for (const k of keys) expect(/[а-яё]/i.test(t(k)), k).toBe(false)
    } finally {
      setLocale('ru')
    }
  })

  it('cooks from the garden: 24 dishes, every crop used, every recipe learnable', () => {
    expect(dishes).toHaveLength(DISHES)
    expect(crops.length).toBeGreaterThan(0)
    const used = new Set(dishes.flatMap((d) => (d.ingredients as Array<{ item?: string }>).map((i) => i.item)))
    for (const c of crops) expect(used.has(`farm:${String(c.short)}`), String(c.id)).toBe(true)
    const taught = new Set(read('content/kitchen/kitchen.errands.json5').map((e) => (e.reward as { recipe?: string }).recipe))
    for (const d of dishes.filter((x) => x.learn === 'errand')) expect(taught.has(String(d.id)), String(d.id)).toBe(true)
    expect(dishes.filter((d) => d.learn === 'villager' || d.learn === 'explore')).toHaveLength(LEARNT_ELSEWHERE)
  })
})
