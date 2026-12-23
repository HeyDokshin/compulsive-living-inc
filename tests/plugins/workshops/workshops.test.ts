import { afterEach, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import JSON5 from 'json5'
import { MeshLambertMaterial, ShaderLib } from 'three'
import { fakeGame, nothing } from '../../helpers/fakeApi'
import { upgrade, type Saver } from '../../helpers/saves'
import { FinishSchema, UI_PATTERNS, finishBackground, locale, t, plan, type Finish, type Services } from '../../../src/sdk'
import { ModelSchema } from '../../../src/engine/types'
import { ModelDefSchema } from '../../../src/engine/models/defs'
import { FinishMaterials } from '../../../src/engine/models/finishMaterial'
import { parseLayers } from '../../../src/engine/models/voxelModel'
import items from '../../../src/plugins/items'
import { createInventory, addItems, refinish, moveSlot, takeFromSlot } from '../../../src/plugins/items/inventory'
import { putInto, type Slot } from '../../../src/plugins/storage/slots'
import decor from '../../../src/plugins/decor'
import crafting, { type RecipeDef } from '../../../src/plugins/crafting'
import workshops, { config } from '../../../src/plugins/workshops'
import { albumSchema, tradeSchema, record, display, submit, type Album } from '../../../src/plugins/workshops/progress'
const content = (file: string) => JSON5.parse(readFileSync('content/' + file + '.json5', 'utf8'))
const data = (file: string) => content('workshops/' + file)
const trades = tradeSchema.array().parse(data('workshops.trades'))
const finish: Finish = { quality: 'patterned', pattern: 'stars', color: '#6789ab' }
afterEach(() => {
  locale.value = 'ru'
  vi.unstubAllGlobals()
})
function island() {
  vi.stubGlobal('document', nothing)
  const g = fakeGame()
  Object.assign(g.api.world as object, { blockerAt: () => null })
  g.load(items)
  g.load(decor)
  g.load(crafting)
  let saved!: Omit<Saver, 'save' | 'load'> & { save: () => Album; load: (a: Album) => void }
  g.api.save = {
    register: (s: typeof saved) => {
      saved = s
    },
  }
  g.load(workshops)
  for (const name of ['decor.pieces', 'crafting.recipes', 'workshops.trades']) {
    for (const entry of data(name)) g.registry(name.replace('.', ':')).register(entry, 'workshops')
  }
  return { g, saved, services: g.services as unknown as Services }
}
it('an album saved by the first version of the save opens: what was made stays, what it had not yet starts empty', () => {
  const { saved } = island()
  expect(saved.version).toBe(2)
  const made = { item: 'workshops:basket', finish }
  const old = { works: { 'workshops:basket_recipe': made }, orders: ['workshops:basket_recipe'] }
  saved.load(upgrade<Album>(saved, JSON.parse(JSON.stringify(old)), 1))
  expect(JSON.parse(JSON.stringify(saved.save()))).toEqual({ ...old, shelf: [], displays: {} })
  // and what is not an album at all is not taken for one
  expect(() => upgrade(saved, { works: [1] }, 1)).toThrow()
})
it('registers 30 distinct giftable pieces, models, translated lessons and recipes with real plugin schemas', () => {
  const { g, services, saved } = island()
  const player = g.player(24)
  const models = ModelDefSchema.array().parse(data('models'))
  const objects = models.filter((m) => trades.some((b) => b.recipes.includes(m.id)))
  expect(new Set(objects.map((m) => JSON.stringify(m.layers))).size).toBe(30)
  // a mentor and their tool are rigs, every part of them a drawn model
  const rigs = JSON5.parse(readFileSync('content/workshops/rigs.json5', 'utf8')) as Array<{ id: string; round?: object; parts: Array<{ model: string }> }>
  // the mentors are soft figures like the islanders: round, with a coat
  for (const b of trades) {
    const rig = rigs.find((r) => r.id === b.mentor)!
    expect(rig.round, b.mentor).toBeDefined()
    for (const part of rig.parts) expect(models.find((m) => m.id === part.model)?.fur?.keys.f, part.model).toBeGreaterThan(0)
  }
  for (const b of trades)
    for (const id of [b.mentor, b.tool]) {
      const parts = rigs.find((r) => r.id === id)?.parts
      expect(parts?.length, id).toBeGreaterThan(1)
      for (const part of parts!) expect(models.find((m) => m.id === part.model)?.layers, part.model).toBeDefined()
    }
  for (const o of data('wardrobe.options')) expect(models.find((m) => m.id === o.parts.top)?.sdf).toBeDefined()
  for (const m of models) if (m.layers) expect(parseLayers(m.layers!, m.palette).voxels.some(Boolean)).toBe(true)
  expect(trades).toHaveLength(3)
  const base = content('items/items').entries as { id: string; tags?: string[] }[]
  const sources = new Map(['core:wood', 'core:stick', 'core:stone', 'core:shell', 'core:apple'].map((id) => [id, base.find((i) => i.id === id)!]))
  for (const item of sources.values()) expect(item).toBeTruthy()
  sources.set('garden:rose_red', { id: 'garden:rose_red', tags: ['garden:flowers'] })
  const book = services['crafting:book']
  locale.value = 'en'
  for (const b of trades) {
    const supply = new Map([...sources.keys()].map((id) => [id, 10]))
    for (const key of [b.speaker, b.name, b.intro, ...b.lessons.map((l) => l.line), ...b.orders.map((o) => o.hint), ...b.shows.map((s) => s.name)])
      expect(t(key)).not.toMatch(/[а-яё]/i)
    for (const id of b.recipes) {
      expect(book.knows(id)).toBe(false)
      expect(book.learn(id)).toBe(true)
      const recipe = g.registry('crafting:recipes').get(id) as RecipeDef
      expect(recipe.piece).toBe(id)
      expect(models.some((m) => m.id === id)).toBe(true)
      const take = plan(recipe.ingredients, supply, (i, tag) => sources.get(i)?.tags?.includes(tag.slice(1)) ?? false)
      expect(take, id).not.toBeNull()
      const item = services['decor:pieces'].itemId(id, 'default')
      const def = g.registry('items').get(item) as { id: string; name: string; price: number }
      expect(def.price).toBeGreaterThan(0)
      expect(t(def.name)).not.toMatch(/[а-яё]/i)
      supply.set(item, recipe.count)
      g.events.emit('crafting:crafted', { actor: player, recipe: id, item, count: recipe.count })
    }
  }
  const a = saved.save()
  expect(Object.keys(a.works)).toHaveLength(30)
  saved.load(JSON.parse(JSON.stringify(a)))
  expect(saved.save()).toEqual(a)
})
it('allows exhibitions before orders, only pays once, freezes displays and accepts reverse order', () => {
  let a = albumSchema.parse({})
  const settings = config.parse({})
  for (const trade of trades) {
    for (const recipe of trade.recipes) a = record(a, recipe, recipe + '_default')
    for (const [i, s] of [...trade.shows, { works: [trade.study, trade.project] }].entries()) {
      const key = trade.id + '/' + i
      expect(display(a, key, ['unmade'])).toBe(a)
      a = display(a, key, s.works)
      expect(display(a, key, s.works)).toBe(a)
    }
    for (const o of [...trade.orders].reverse()) {
      if (o.color || o.quality) expect(submit(a, o)).toBe(a)
      const f = FinishSchema.parse({ quality: o.quality ?? 'normal', color: o.color ?? settings.colors[0], pattern: o.pattern ?? 'hearts' })
      a = record(a, o.recipe, o.recipe + '_default', f)
      a = submit(a, o)
      expect(submit(a, o)).toBe(a)
    }
  }
  expect(a.orders).toHaveLength(12)
  expect(Object.keys(a.displays)).toHaveLength(9)
  expect(
    Object.values(a.displays)
      .flat()
      .every((p) => !p.finish),
  ).toBe(true)
})
it('splits one legacy item, keeps it equipped, separates different finishes and rejects failed payments atomically', () => {
  const inv = createInventory(2)
  addItems(inv, 'a', 4, 10)
  inv.equipped = 0
  const no = vi.fn(() => false)
  const yes = vi.fn(() => true)
  expect(refinish(inv, 0, finish, no)).toBe('funds')
  expect(inv.slots[0]).toEqual({ id: 'a', count: 4 })
  expect(refinish(inv, 0, finish, yes)).toBe('done')
  expect(inv.slots[0]).toEqual({ id: 'a', count: 1, finish })
  expect(refinish(inv, 1, finish, yes)).toBe('full')
  const store = vi.fn()
  expect(refinish(inv, 1, finish, no, store)).toBe('funds')
  expect(store).not.toHaveBeenCalled()
  expect(inv.slots[1]).toEqual({ id: 'a', count: 3 })
  expect(refinish(inv, 0, finish, yes)).toBe('unchanged')
  expect(yes).toHaveBeenCalledTimes(1)
  moveSlot(inv, 0, 1, () => 10)
  expect(inv.equipped).toBe(1)
  const unit = takeFromSlot(inv, 1, 1)!
  const slots: Slot[] = [{ id: 'a', count: 1 }, null]
  expect(putInto(slots, unit.id, 1, 10, unit.finish)).toBe(0)
  expect(slots[1]).toEqual({ id: 'a', count: 1, finish })
  expect(putInto(slots, 'a', 1, 10, { ...finish, pattern: 'waves' })).toBe(1)
})
it('keeps colour and pattern on overflow, pickup, placement and recovery of the selected unit', () => {
  const { g, services } = island()
  const inv = services['items:inventory'],
    p = g.player(2),
    id = 'workshops:basket_default'
  inv.give(p, id, 2, { quiet: true })
  inv.give(p, id, 1, { quiet: true, finish })
  const drop = [...g.entities].find((e) => e.item)!
  expect(drop.item?.finish).toEqual(finish)
  expect(drop.model?.finish).toEqual(finish)
  inv.take(p, 0, 1)
  g.act('items:pickup', { actor: p, target: drop })
  expect(p.inventory!.slots[0]?.finish).toEqual(finish)
  inv.equip(p, 0)
  g.registry('blocks').register({ id: 'core:grass', tags: ['core:ground'] } as never, 'core')
  g.act('decor:place', { actor: p, held: id, x: 11, z: 10, y: 5 })
  const placed = [...g.entities].find((e) => e.decor)!
  expect(placed?.decor?.finish).toEqual(finish)
  expect(services['decor:pieces'].take(p, placed)).toBe(true)
  expect(p.inventory!.slots[0]?.finish).toEqual(finish)
  expect(p.inventory!.slots[1]?.finish).toBeUndefined()
})
it('validates garment saves, patterned overlays and separate cached materials', () => {
  for (const pattern of UI_PATTERNS) {
    const f = { ...finish, pattern }
    expect(finishBackground(f)).toContain('data:image/svg')
    expect(ModelSchema.parse({ clothing: { hat: f, top: f } }).clothing?.hat).toEqual(f)
  }
  expect(FinishSchema.safeParse({ quality: 'patterned', color: '#111111' }).success).toBe(false)
  const cache = new FinishMaterials(),
    base = new MeshLambertMaterial()
  expect(cache.get(base)).toBe(base)
  for (const quality of ['normal', 'mythical', 'whimsical'] as const) {
    const f = { quality, color: '#ff0000' }
    const m = cache.get(base, f)
    expect(m).not.toBe(base)
    expect(m).toBe(cache.get(base, f))
    const s = { ...ShaderLib.lambert, uniforms: {} }
    m.onBeforeCompile(s as never, {} as never)
    expect(s.fragmentShader).toContain('uniform vec3 uDye')
    expect(s.vertexShader).toContain('vDyePos=position')
  }
  cache.clear()
})
