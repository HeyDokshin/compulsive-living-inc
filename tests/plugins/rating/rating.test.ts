import { describe, expect, it } from 'vitest'
import { DEFAULT_RULES, rate, styleOf, type Census, type Thing } from '../../../src/plugins/rating/logic'

const thing = (piece: string, style = 'wood', quality: Thing['quality'] = 'normal'): Thing => ({ piece, style, quality })
const island = (c: Partial<Census>): Census => ({ bushes: 0, flowers: 0, things: [], ...c })
const part = (c: Census, id: string) => rate(c, DEFAULT_RULES).parts.find((p) => p.id === id)!
const many = (n: number, make: (i: number) => Thing) => Array.from({ length: n }, (_, i) => make(i))

describe('island rating', () => {
  it('an empty island has no stars, and every criterion says what it gave', () => {
    const r = rate(island({}), DEFAULT_RULES)
    expect(r.stars).toBe(0)
    expect(r.score).toBe(0)
    expect(r.parts.map((p) => p.id)).toEqual(['plants', 'count', 'variety', 'style', 'quality'])
    expect(r.parts.every((p) => p.points === 0 && p.max > 0)).toBe(true)
  })

  it('the score is the sum of the parts, and no part gives more than its share', () => {
    const c = island({ bushes: 500, flowers: 500, things: many(400, (i) => thing(`p${i}`, 'wood', 'mythical')) })
    const r = rate(c, DEFAULT_RULES)
    expect(r.score).toBe(Math.round(r.parts.reduce((s, p) => s + p.points, 0)))
    for (const p of r.parts) expect(p.points).toBeLessThanOrEqual(p.max)
    expect(r.stars).toBe(10)
    expect(r.next).toBeNull()
  })

  it('more of the same gives less each time', () => {
    const at = (n: number) => part(island({ flowers: n }), 'plants').points
    expect(at(10) - at(0)).toBeGreaterThan(at(20) - at(10))
    expect(at(20) - at(10)).toBeGreaterThan(at(40) - at(30))
  })

  it('one piece put out again and again stops counting', () => {
    const benches = (n: number) => part(island({ things: many(n, () => thing('bench')) }), 'count').points
    expect(benches(2)).toBeGreaterThan(benches(1))
    expect(benches(200) - benches(20)).toBeLessThan(0.01)
    const different = part(island({ things: many(20, (i) => thing(`p${i}`)) }), 'count').points
    expect(different).toBeGreaterThan(benches(200) * 2)
  })

  it('variety counts the kinds of things, not how many of each', () => {
    const a = part(island({ things: [thing('bench'), thing('lamp'), thing('crate')] }), 'variety')
    const b = part(island({ things: [thing('bench'), thing('bench'), thing('bench'), thing('lamp'), thing('crate')] }), 'variety')
    expect(a.amount).toBe(3)
    expect(b.points).toBe(a.points)
  })

  it('things of one style are worth more than the same things at odds', () => {
    const tuned = part(island({ things: many(12, (i) => thing(`p${i}`, 'wood')) }), 'style').points
    const mixed = part(island({ things: many(12, (i) => thing(`p${i}`, ['wood', 'blue', 'pink', 'dark'][i % 4]!)) }), 'style').points
    expect(tuned).toBeGreaterThan(mixed * 2)
    expect(mixed).toBeGreaterThan(0)
  })

  it('a finer quality adds to the rating, the finest most', () => {
    const q = (quality: Thing['quality']) => part(island({ things: many(6, (i) => thing(`p${i}`, 'wood', quality)) }), 'quality').points
    expect(q('normal')).toBe(0)
    expect(q('whimsical')).toBeGreaterThan(0)
    expect(q('patterned')).toBeGreaterThan(q('whimsical'))
    expect(q('mythical')).toBeGreaterThan(q('patterned'))
  })

  it('stars follow the steps of the rules, and `next` tells how far the next one is', () => {
    const rules = { ...DEFAULT_RULES, stars: [1, 2, 3, 4, 5, 6, 7, 8, 9, 1000] }
    const r = rate(island({ flowers: 30, things: many(10, (i) => thing(`p${i}`)) }), rules)
    expect(r.stars).toBe(9)
    expect(r.next).toBe(1000)
  })
})

describe('the style of a colour', () => {
  it('tells wood, pastel families and plain light and dark apart', () => {
    const s = (hex: string) => styleOf(hex, DEFAULT_RULES.styles)
    expect(s('#d9a56c')).toBe('wood')
    expect(s('#8f5e3c')).toBe('wood')
    expect(s('#a8dcc8')).toBe('green')
    expect(s('#9cc77c')).toBe('green')
    expect(s('#a6cbea')).toBe('blue')
    expect(s('#f6bccb')).toBe('pink')
    expect(s('#f6f1e8')).toBe('light')
    expect(s('#444554')).toBe('dark')
  })
})
