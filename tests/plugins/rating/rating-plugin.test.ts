/** The rating plugin over a fake island: what it counts, and what each star brings (the data as shipped). */
import JSON5 from 'json5'
import { describe, expect, it } from 'vitest'
import rating from '../../../src/plugins/rating'
import type { Entity } from '../../../src/sdk'
import { fakeGame } from '../../helpers/fakeApi'
import milestoneData from '../../../content/rating/rating.milestones.json5?raw'

const COLORS: Record<string, string> = { natural: '#d9a56c', blue: '#a6cbea', pink: '#f6bccb' }

function island() {
  const g = fakeGame()
  const letters: Array<{ text: string; gift?: { item: string; count: number } }> = []
  let bells = 0
  let bushes = 0
  g.services['decor:pieces'] = {
    itemId: (piece: string, variant: string) => `${piece}_${variant}`,
    of: (item: string) => ({ variant: { palette: { p: COLORS[item.slice(item.lastIndexOf('_') + 1)] } } }),
  }
  g.services['meadow:bushes'] = { planted: () => bushes }
  g.services['mail:box'] = { send: (l: (typeof letters)[number]) => void letters.push(l) }
  g.services['economy:wallet'] = { add: (n: number) => void (bells += n) }
  g.load(rating)
  for (const m of (JSON5.parse(milestoneData) as { entries: Array<{ id: string }> }).entries) g.registry('rating:milestones').register(m as never, 'test')
  const service = g.services['rating:island'] as { now(): { stars: number; parts: Array<{ id: string; amount: number; points: number }> } }
  const part = (id: string) => service.now().parts.find((p) => p.id === id)!
  const put = (piece: string, variant = 'natural', more: Partial<NonNullable<Entity['decor']>> = {}, x = 10) =>
    g.spawn({ decor: { piece, variant, ...more }, transform: { x, y: 5, z: 10, rotY: 0 } })
  return { g, service, part, put, letters, bells: () => bells, plant: (n: number) => void (bushes = n) }
}

describe('what the rating counts', () => {
  it('bushes planted and flowers', () => {
    const { g, part, plant } = island()
    expect(part('plants').amount).toBe(0)
    plant(4)
    g.spawn({ flower: { species: 'garden:tulip', color: 'red', watered: -1, planted: 0, wild: false } })
    expect(part('plants').amount).toBe(4 * 1.5 + 1)
  })

  it('not the flowers that grew wild', () => {
    const { g, part } = island()
    g.spawn({ flower: { species: 'garden:tulip', color: 'red', watered: -1, planted: 0, wild: true } })
    expect(part('plants').amount).toBe(0)
  })

  it('things out in the open, but not those in rooms or the island’s own', () => {
    const { g, part, put } = island()
    put('decor:bench')
    put('decor:lamp')
    const indoors = put('decor:bed', 'natural', {}, 40)
    const trail = put('decor:low_bench')
    g.api.interiors!.roomAt = ((x: number) => (x === indoors.transform!.x ? { id: 'house' } : null)) as never
    g.hooks.tap('decor:fixed', (fixed, { entity }) => fixed || entity === trail)
    expect(part('variety').amount).toBe(2)
  })

  it('the style of each thing’s main colour, a dye over it', () => {
    const { part, put } = island()
    put('decor:bench', 'natural')
    put('decor:crate', 'natural')
    const tuned = part('style').amount
    put('decor:lamp', 'blue', { finish: { quality: 'normal', color: '#d9a56c' } })
    expect(part('style').amount).toBeGreaterThan(tuned)
    put('decor:sign', 'pink')
    expect(part('style').amount).toBeLessThan(3)
  })

  it('a finish’s quality, and a rare pattern as a patterned thing', () => {
    const { part, put } = island()
    put('decor:bench')
    expect(part('quality').amount).toBe(0)
    put('decor:crate', 'natural', { finish: { quality: 'mythical', color: '#d9a56c' } })
    put('decor:lamp', 'natural', { pattern: 'decor:stars' })
    expect(part('quality').amount).toBe(2.5 + 1.5)
  })
})

describe('what a star brings', () => {
  const furnish = (put: ReturnType<typeof island>['put'], n: number) => {
    for (let i = 0; i < n; i++) put(`decor:p${i}`)
  }

  it('a letter once for every star reached, with a present or whistles', () => {
    const { g, service, put, letters, bells } = island()
    furnish(put, 7)
    expect(service.now().stars).toBe(2)
    g.day(101)
    expect(letters.map((l) => l.gift?.item)).toEqual(['meadow:bush', undefined])
    expect(bells()).toBe(1500)
    g.day(102)
    g.day(101)
    expect(letters).toHaveLength(2)
    expect(bells()).toBe(1500)
  })

  it('nothing twice when the rating falls and rises again', () => {
    const { g, put, letters } = island()
    furnish(put, 7)
    g.day(101)
    const before = letters.length
    for (const e of [...g.entities]) if (e.decor) g.entities.delete(e)
    g.day(102)
    furnish(put, 7)
    g.day(103)
    expect(letters).toHaveLength(before)
  })

  it('tells when the stars change from one morning to the next', () => {
    const { g, put } = island()
    const seen: Array<{ stars: number; before: number }> = []
    g.events.on('rating:changed', (e) => void seen.push(e))
    g.day(101)
    furnish(put, 7)
    g.day(102)
    expect(seen).toEqual([{ stars: 2, before: 0 }])
  })

  it('a present waits for the post box', () => {
    const { g, put, letters } = island()
    const box = g.services['mail:box']
    delete g.services['mail:box']
    furnish(put, 7)
    g.day(101)
    g.services['mail:box'] = box
    g.day(102)
    expect(letters.map((l) => l.gift?.item)).toEqual(['meadow:bush'])
  })

  it('whistles wait for a purse to put them in', () => {
    const { g, put, letters, bells } = island()
    const purse = g.services['economy:wallet']
    delete g.services['economy:wallet']
    furnish(put, 7)
    g.day(101)
    expect(letters.map((l) => l.gift?.item)).toEqual(['meadow:bush'])
    g.services['economy:wallet'] = purse
    g.day(102)
    expect(letters).toHaveLength(2)
    expect(bells()).toBe(1500)
  })
})
