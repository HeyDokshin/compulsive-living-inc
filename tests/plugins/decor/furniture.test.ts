/** The furniture set: finishes for each part, every combination a thing of its own, old ids as they were. */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { EventBus } from '../../../src/engine/events/EventBus'
import { Hooks } from '../../../src/engine/events/Hooks'
import { locale, t } from '../../../src/engine/i18n/i18n'
import { ID_PATTERN, Registry } from '../../../src/engine/registry/Registry'
import type { GameEvents, GameHooks } from '../../../src/engine/types'
import decor, { type DecorPieces, type PieceDef } from '../../../src/plugins/decor'
import { choiceRows, expandVariants, finishKey, variantWith, type FinishDef } from '../../../src/plugins/decor/finishes'
import { shelfPool } from '../../../src/plugins/shop/levels'
import { letterGifts, LETTER_SKIP } from '../../../src/plugins/villagers/letterGifts'
import type { ItemDef, PluginApi } from '../../../src/sdk'
import { repoJson5 } from '../../helpers/content'
import { nothing } from '../../helpers/fakeApi'

const read = <T>(file: string): T[] => {
  const raw = repoJson5<T[] | { entries: T[] }>(`content/${file}.json5`)
  return Array.isArray(raw) ? raw : raw.entries
}
let finishes: FinishDef[] = []
let pieces: PieceDef[] = []
/** The pieces made of parts: the set. */
let set: PieceDef[] = []
beforeAll(() => {
  finishes = read<FinishDef>('decor/decor.finishes')
  pieces = read<PieceDef>('decor/decor.pieces')
  set = pieces.filter((p) => p.parts)
})
const piece = (id: string) => pieces.find((p) => p.id === id)!
/** Every finish of every piece of the set, as the plugin makes them. */
const variants = () => set.flatMap((p) => expandVariants(p, finishes))

const COUNT: Record<string, number> = {
  'decor:bed': 120,
  'decor:table': 144,
  'decor:coffee_table': 144,
  'decor:stool': 144,
  'decor:bar_stool': 144,
  'decor:chest': 48,
  'decor:casket': 48,
  'decor:table_lamp': 120,
  'decor:floor_lamp': 120,
  'decor:rocking_chair': 120,
  'decor:hearth_chair': 120,
  'decor:cloud_chair': 120,
  'decor:wide_bed': 120,
  'decor:pouf': 120,
  'decor:mushroom_lamp': 120,
  'decor:sideboard': 144,
  'decor:low_bench': 144,
  'decor:rack': 120,
}
/** What islands already have. */
const OLD: Record<string, string[]> = {
  'decor:bed': ['mint', 'pink', 'blue', 'yellow'],
  'decor:table': ['natural', 'dark', 'white'],
  'decor:stool': ['natural', 'white', 'mint'],
  'decor:chest': ['natural', 'dark', 'blue', 'pink'],
  'decor:table_lamp': ['cream'],
  'decor:floor_lamp': ['cream', 'pink', 'mint'],
}

describe('combinations of finishes', () => {
  it('make 2160 things out of eighteen', () => {
    expect(Object.fromEntries(set.map((p) => [p.id, expandVariants(p, finishes).length]))).toEqual(COUNT)
    expect(variants()).toHaveLength(2160)
  })

  it('keep the old variants, first and not as combinations', () => {
    for (const [id, old] of Object.entries(OLD)) {
      const all = expandVariants(piece(id), finishes)
      expect(all.slice(0, old.length).map((v) => v.id)).toEqual(old)
      expect(all.filter((v) => !v.combo).map((v) => v.id)).toEqual(old)
    }
  })

  it('are each there once, with a valid id, a colour for both parts and for the parcel', () => {
    for (const p of set) {
      const all = expandVariants(p, finishes)
      expect(new Set(all.map((v) => v.id)).size).toBe(all.length)
      expect(new Set(all.map((v) => JSON.stringify([v.choice!.a, v.choice!.b]))).size).toBe(all.length)
      for (const v of all) {
        expect(`${p.id}_${v.id}`).toMatch(ID_PATTERN)
        for (const key of ['a', 'b', 'p', 'P']) expect(v.palette[key], `${p.id} ${v.id} ${key}`).toMatch(/^(own|#[0-9a-f]{6})$/i)
      }
    }
  })

  it('are found by what each part is made of; an old one under its old id', () => {
    const bed = { ...piece('decor:bed'), variants: expandVariants(piece('decor:bed'), finishes) }
    expect(variantWith(bed, { a: 'oak', b: 'mint' })?.id).toBe('mint')
    expect(variantWith(bed, { a: 'walnut', b: 'navy' })?.id).toBe('walnut_navy')
    expect(variantWith(bed, { a: 'walnut', b: 'nothing' })).toBeUndefined()
  })

  it('are chosen part by part: a row for each, the rest staying as it is', () => {
    const bed = { ...piece('decor:bed'), variants: expandVariants(piece('decor:bed'), finishes) }
    const rows = choiceRows(bed, 'walnut_navy', finishes)
    expect(rows.map((r) => [r.label, r.options.length, r.options.find((o) => o.active)?.variant])).toEqual([
      ['dc.part.frame', 12, 'walnut_navy'],
      ['dc.part.quilt', 10, 'walnut_navy'],
    ])
    expect(rows[0]!.options[0]).toMatchObject({ variant: 'oak_navy', name: 'дуб' })
    expect(rows[1]!.options[0]!.variant).toBe('walnut_mint')
    // without parts: its colours in a row of their own
    const bench = choiceRows(piece('decor:bench'), 'white', finishes)
    expect(bench.map((r) => [r.label, r.options.length])).toEqual([['', piece('decor:bench').variants.length]])
    expect(bench[0]!.options.find((o) => o.active)?.variant).toBe('white')
  })

  it('leave pieces without parts as they are', () => {
    const bench = piece('decor:bench')
    expect(expandVariants(bench, finishes)).toBe(bench.variants)
  })

  it('are named in Russian and English', () => {
    const keys = [...finishes.map(finishKey), ...set.map((p) => `dc.${p.id}`), ...set.flatMap((p) => p.parts!.map((x) => x.label))]
    for (const lang of ['ru', 'en'] as const) {
      locale.value = lang
      expect(
        keys.filter((k) => t(k) === k),
        lang,
      ).toEqual([])
    }
  })
})

// the glow of lamps is drawn on a canvas (put back after every test: `unstubGlobals` in vite.config.ts)
beforeEach(() => void vi.stubGlobal('document', nothing))

/** The decor plugin over the real content. */
function shop() {
  const registries: Record<string, Registry<{ id: string }>> = {}
  const registry = (name: string) => (registries[name] ??= new Registry<{ id: string }>(name))
  const services: Record<string, unknown> = {}
  const own: Record<string, unknown> = {
    id: 'decor',
    config: { define: (schema: { parse(v: unknown): unknown }) => schema.parse({}) },
    createRegistry: registry,
    registry,
    findRegistry: registry,
    services: { provide: (n: string, v: unknown) => (services[n] = v), get: (n: string) => services[n], find: (n: string) => services[n] },
    events: new EventBus<GameEvents>(),
    hooks: new Hooks<GameHooks>(),
  }
  decor.setup!(new Proxy(own, { get: (o, k) => (k in o ? o[k as string] : nothing) }) as unknown as PluginApi)
  const fill = (name: string, list: Array<{ id: string }>) => list.forEach((e) => registry(name).register(e, 'content'))
  fill('decor:finishes', finishes)
  fill('decor:patterns', read('decor/decor.patterns'))
  fill('decor:pieces', pieces)
  return { items: registry('items') as unknown as Registry<ItemDef>, pieces: services['decor:pieces'] as DecorPieces }
}

describe('the set as items', () => {
  it('has rare ones too, old and new, found by their id', () => {
    const s = shop()
    for (const [id, variant, pattern] of [
      ['decor:bed_mint_rare_stars', 'mint', 'decor:stars'],
      ['decor:bed_walnut_navy_rare_dots', 'walnut_navy', 'decor:dots'],
    ] as const) {
      expect(s.items.has(id)).toBe(true)
      const of = s.pieces.of(id)!
      expect([of.piece.id, of.variant.id, of.pattern?.id]).toEqual(['decor:bed', variant, pattern])
      expect(s.pieces.itemId('decor:bed', variant, pattern)).toBe(id)
    }
  })

  it('tags combinations apart from what the shop always had', () => {
    const { items } = shop()
    const tags = (id: string) => items.get(id)!.tags
    expect(tags('decor:bed_mint')).toEqual(['decor:pieces', 'decor:bed'])
    expect(tags('decor:bed_mint_rare_stars')).toEqual(['decor:pieces', 'decor:rare'])
    expect(tags('decor:bed_walnut_navy')).toEqual(['decor:pieces', 'decor:combo', 'decor:bed'])
    expect(tags('decor:bed_walnut_navy_rare_stars')).toEqual(['decor:pieces', 'decor:combo_rare'])
    // any plain finish of a piece answers to the piece's id as a tag; the rare ones are not given away by it
    expect(items.isTagged('decor:bed_mint', '#decor:bed')).toBe(true)
    expect(items.isTagged('decor:bed_mint_rare_stars', '#decor:bed')).toBe(false)
  })

  it('names a thing by what it is made of', () => {
    const { items } = shop()
    expect(items.get('decor:bed_walnut_navy')!.name).toBe('Кровать (орех · синяя ткань)')
    expect(items.get('decor:bench_mint')!.name).toBe('Скамейка (мятная)')
  })
})

describe('where the set turns up', () => {
  const combos = (items: Registry<ItemDef>, ids: string[]) => ids.filter((id) => items.isTagged(id, '#decor:combo') || items.isTagged(id, '#decor:combo_rare'))
  const shelf = (id: string) => read<{ id: string; tag?: string; exclude?: string | string[] }>('shop/shop.shelves').find((x) => x.id === id)!

  it('combinations come only to the shelf of things made to order', () => {
    const { items } = shop()
    for (const id of ['shop:daily', 'shop:special']) {
      const pool = shelfPool(shelf(id), items)
      expect(pool, id).toContain(id === 'shop:daily' ? 'decor:bed_mint' : 'decor:bed_mint_rare_stars')
      expect(combos(items, pool), id).toEqual([])
    }
    const custom = shelfPool(shelf('shop:custom'), items)
    // every combination, and none of the finishes the shop always had
    expect(custom).toHaveLength(variants().filter((v) => v.combo).length)
    expect(custom.every((id) => items.isTagged(id, '#decor:combo'))).toBe(true)
  })

  it('the everyday shelf has plain pieces only: a rare one is found by luck, or on the special shelf', () => {
    const { items } = shop()
    const daily = shelfPool(shelf('shop:daily'), items)
    expect(daily).toContain('decor:bed_mint')
    expect(daily.filter((id) => items.isTagged(id, '#decor:rare'))).toEqual([])
    const special = new Set(shelfPool(shelf('shop:special'), items))
    expect(special.size).toBeGreaterThan(0)
    expect(daily.filter((id) => special.has(id))).toEqual([])
  })

  it('letters and the special prize bring none by chance', () => {
    const { items } = shop()
    const letters = letterGifts(items, ['#decor:pieces'], LETTER_SKIP).map((i) => i.id)
    expect(letters).toContain('decor:bed_mint')
    expect(combos(items, letters)).toEqual([])
    const prize = read<{ id: string; tag?: string }>('quests/quests.rewards').find((x) => x.id === 'quests:r_special')!
    expect(combos(items, shelfPool(prize, items))).toEqual([])
  })

  it('neighbours have furniture that exists', () => {
    const { pieces: all } = shop()
    const homes = read<{ id: string; furniture: Array<{ piece: string; variant: string }> }>('villagers/villagers.homes')
    const missing = homes.flatMap((h) =>
      h.furniture.filter((f) => !all.get(f.piece)?.variants.some((v) => v.id === f.variant)).map((f) => `${h.id} ${f.piece} ${f.variant}`),
    )
    expect(missing).toEqual([])
    expect(new Set(homes.map((h) => h.furniture.find((f) => f.piece === 'decor:bed')!.variant)).size).toBe(homes.length)
  })
})
