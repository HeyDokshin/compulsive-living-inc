/** Nothing is bought to be sold at a profit: the real market over the prices as shipped. */
import JSON5 from 'json5'
import { beforeAll, describe, expect, it } from 'vitest'
import { setLocale } from '../../../src/engine/i18n/i18n'
import economy, { type Market, type Wallet } from '../../../src/plugins/economy'
import { fakeGame } from '../../helpers/fakeApi'

const files = import.meta.glob<string>('../../../content/*/*.json5', { query: '?raw', import: 'default', eager: true })
const entries = <T>(end: string): T[] =>
  Object.entries(files)
    .filter(([path]) => path.endsWith(`/${end}`))
    .flatMap(([, text]) => {
      const data = JSON5.parse(text) as T[] | { entries: T[] }
      return Array.isArray(data) ? data : data.entries
    })

const pieces = entries<{ id: string; price?: number }>('decor.pieces.json5')
const recipes = entries<{ id: string; learned?: string; cardPrice?: number }>('crafting.recipes.json5')
const calendar = entries<{ id: string; shop?: Array<{ item: string; price: number }> }>('events.calendar.json5')
const shelves = entries<{ id: string; tag?: string | string[]; markup: number }>('shop.shelves.json5')

/** What the two things the market is asked about cost in the shop. */
const PRICE = 1000
/** The most the box ever pays for a piece of furniture and for a recipe card, as a share of the price. */
let piece = 0
let card = 0
beforeAll(() => {
  const g = fakeGame()
  for (const c of entries<{ id: string }>('economy.market.json5')) g.registry('economy:market').register(c, 'economy')
  g.items({ id: 't:piece', price: PRICE, tags: ['decor:pieces'] }, { id: 't:card', price: PRICE, tags: ['crafting:cards'] })
  g.load(economy as never)
  const market = g.services['economy:market'] as Market
  const best = (id: string) => {
    let most = 0
    for (let day = 0; day < 2000; day++) {
      g.time.dayIndex = day
      most = Math.max(most, market.sellPrice(id) / PRICE)
    }
    return most
  }
  piece = best('t:piece')
  card = best('t:card')
})

describe('buying to sell', () => {
  it('pays off on no shelf of the shop', () => {
    expect(piece).toBeGreaterThan(1) // a good day is worth waiting for…
    const bad = shelves.filter(
      (s) => ([s.tag ?? []].flat().some((tag) => tag.startsWith('#decor:')) && s.markup < piece) || (s.tag === '#crafting:cards' && s.markup < card),
    )
    expect(bad.map((s) => s.id)).toEqual([]) // …with what one made, not with what one bought
  })

  it('pays off with no guest of the island either', () => {
    const bad: string[] = []
    let seen = 0
    for (const ev of calendar)
      for (const { item, price } of ev.shop ?? []) {
        const recipe = recipes.find((r) => item === `crafting:card_${r.id.split(':')[1]}`)
        const of = pieces.filter((p) => item.startsWith(`${p.id}_`)).sort((a, b) => b.id.length - a.id.length)[0]
        const worth = recipe ? (recipe.cardPrice ?? 500) * card : of ? (of.price ?? 100) * piece : 0
        if (worth) seen++
        if (worth > price) bad.push(`${ev.id} ${item}: ${price} → ${Math.round(worth)}`)
      }
    expect(seen).toBeGreaterThan(20)
    expect(bad).toEqual([])
  })
})

describe('the wallet on the morning page', () => {
  const line = (sum: number) => {
    const g = fakeGame()
    g.load(economy as never)
    ;(g.services['economy:wallet'] as Wallet).add(sum)
    return (g.registry('daily:sections').get('economy:wallet') as unknown as { line(): { text: string } }).line().text
  }

  it('says the word in the form that goes with the number', () => {
    expect([21, 22, 25, 1200].map(line)).toEqual([
      'В кошельке 21 свистулька.',
      'В кошельке 22 свистульки.',
      'В кошельке 25 свистулек.',
      'В кошельке 1\u00a0200 свистулек.',
    ])
    setLocale('en')
    expect([1, 2, 1200].map(line)).toEqual(['1 whistle in the wallet.', '2 whistles in the wallet.', '1,200 whistles in the wallet.'])
  })
})
