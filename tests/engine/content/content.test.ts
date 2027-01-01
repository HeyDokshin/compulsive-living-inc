import { describe, expect, it, vi } from 'vitest'
import JSON5 from 'json5'
import { ID_PATTERN } from '../../../src/engine/registry/Registry'
import { ContentLoader } from '../../../src/engine/content/ContentLoader'
import { RegistryHub } from '../../../src/engine/registry/RegistryHub'
import { Entities } from '../../../src/engine/ecs/Entities'
import { EventBus } from '../../../src/engine/events/EventBus'
import { Hooks } from '../../../src/engine/events/Hooks'
import { BlockSchema, PrefabSchema, type GameEvents, type GameHooks, type PrefabDef } from '../../../src/engine/types'
import { DrawingSchema, type DrawingDef } from '../../../src/engine/models/drawings'
import type { z } from 'zod'

describe('blocks', () => {
  it('have a sound for footsteps only; a mod that still names one for digging loads', () => {
    const block = BlockSchema.parse({ id: 'mod:clay', name: 'Clay', color: '#b08060', sounds: { step: 'mod:step', dig: 'mod:dig' } })
    expect(block.sounds).toEqual({ step: 'mod:step' })
  })
})

describe('ContentLoader + prefabs', () => {
  it('loads packs into registries (incl. plugin registries) and reloads cleanly', () => {
    const hub = new RegistryHub()
    hub.create('blocks', undefined, 'engine')
    hub.create('fishing:baits', undefined, 'fishing')
    const loader = new ContentLoader(hub)
    loader.setFiles({
      '/content/core/blocks.json5': `{ entries: [{ id: 'core:grass' }], tags: { 'core:ground': ['core:grass'] } }`,
      '/content/fishing/fishing.baits.json5': `[{ id: 'fishing:worm' }]`,
    })
    expect(loader.reloadAll().sort()).toEqual(['core', 'fishing'])
    expect(hub.get('blocks').isTagged('core:grass', '#core:ground')).toBe(true)
    expect(hub.get('fishing:baits').has('fishing:worm')).toBe(true)
    loader.setFiles({ '/content/core/blocks.json5': `[{ id: 'core:sand' }]` })
    loader.reloadAll()
    expect(hub.get('blocks').ids()).toEqual(['core:sand'])
  })

  it('a file of `drawings/` is the photo of the drawing of its name; one without says so', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const hub = new RegistryHub()
    hub.create('drawings', DrawingSchema as z.ZodType<DrawingDef>, 'engine')
    const loader = new ContentLoader(hub)
    const failed: string[] = []
    loader.onError = (_, message) => failed.push(message)
    loader.setFiles(
      { '/content/fest/drawings.json5': `[{ id: 'fest:pip', size: [30, 40] }, { id: 'fest:sign', size: [30, 40], ink: [{ d: 'M0 0' }] }]` },
      { '/content/fest/drawings/pip.webp': 'pip.url', '/content/fest/drawings/lost.webp': 'lost.url' },
    )
    loader.reloadAll()
    expect(hub.get('drawings').get('fest:pip')).toMatchObject({ url: 'pip.url', ink: [] })
    expect(hub.get('drawings').get('fest:sign')).not.toHaveProperty('url')
    expect(failed).toEqual([expect.stringContaining('fest:lost')])
  })

  it('spawns prefabs with inheritance, overrides, hooks and validation', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const hub = new RegistryHub()
    const prefabs = hub.create<PrefabDef>('prefabs', PrefabSchema as z.ZodType<PrefabDef>, 'engine')
    prefabs.register({ id: 't:base', components: { name: 'base', model: { color: '#111' } } } as PrefabDef, 'test')
    prefabs.register({ id: 't:child', extends: 't:base', components: { model: { size: [2, 2, 2] } } } as PrefabDef, 'test')
    const hooks = new Hooks<GameHooks>()
    hooks.tap('entity:beforeSpawn', (c) => ({ ...c, name: c.name + '!' }))
    const ents = new Entities(prefabs, new EventBus<GameEvents>(), hooks)
    const e = ents.spawn('t:child', { transform: { x: 1, y: 2, z: 3, rotY: 0 } })
    expect(e.name).toBe('base!')
    expect(e.model).toEqual({ shape: 'box', size: [2, 2, 2], color: '#111', anchor: 'bottom' })
    expect(e.prefab).toBe('t:child')
    expect(e.uid).toBe(1)
    expect(() => ents.spawn({ transform: { x: 'no' } as never })).toThrow(/transform/)
  })
})

describe('shipped content', () => {
  it('has only valid ids, and every model a rig asks for exists', () => {
    const files = import.meta.glob<string>(['../../../content/**/*.json5', '../../../mods/*/content/*.json5'], { query: '?raw', import: 'default', eager: true })
    const bad: string[] = []
    const ids = new Set<string>()
    const wanted: string[] = []
    for (const [path, text] of Object.entries(files)) {
      const data = JSON5.parse(text) as unknown
      const entries = (Array.isArray(data) ? data : ((data as { entries?: unknown[] }).entries ?? [])) as Array<{
        id?: string
        parts?: Array<{ model?: string }>
      }>
      for (const e of entries) {
        if (!e.id) continue
        if (!ID_PATTERN.test(e.id)) bad.push(`${path}: ${e.id}`)
        if (path.endsWith('/models.json5')) ids.add(e.id)
        if (path.endsWith('/rigs.json5')) for (const p of e.parts ?? []) if (p.model) wanted.push(p.model)
      }
    }
    // (far more content files than this: fewer means the glob no longer finds them)
    expect(Object.keys(files).length).toBeGreaterThan(20)
    expect(ids.size).toBeGreaterThan(0)
    expect(wanted.length).toBeGreaterThan(0)
    expect(bad).toEqual([])
    expect(wanted.filter((m) => !ids.has(m))).toEqual([])
  })

  it('has every item and decor piece referenced by events:calendar and crafting:recipes', () => {
    const files = import.meta.glob<string>(['../../../content/**/*.json5'], { query: '?raw', import: 'default', eager: true })
    const itemIds = new Set<string>()
    const pieceIds = new Set<string>()
    const calendar: Array<{ id: string; shop?: Array<{ item: string }>; decor?: Array<{ piece: string }> }> = []
    const recipes: Array<{ id: string; piece?: string; item?: string; learned?: string; ingredients?: Array<{ item?: string }> }> = []

    const entriesOf = (text: string) => {
      const data = JSON5.parse(text) as unknown
      return (Array.isArray(data) ? data : ((data as { entries?: unknown[] }).entries ?? [])) as Array<Record<string, unknown>>
    }

    for (const [path, text] of Object.entries(files)) {
      const entries = entriesOf(text)
      if (path.endsWith('/items.json5')) {
        for (const e of entries) if (typeof e.id === 'string') itemIds.add(e.id)
      } else if (path.endsWith('/decor.pieces.json5')) {
        for (const p of entries) {
          if (typeof p.id !== 'string') continue
          pieceIds.add(p.id)
          const variants = Array.isArray(p.variants) ? (p.variants as Array<{ id?: string }>) : []
          for (const v of variants) if (v.id) itemIds.add(`${p.id}_${v.id}`)
        }
      } else if (
        path.endsWith('/house.finishes.json5') ||
        path.endsWith('/landscaping.paths.json5') ||
        path.endsWith('/kitchen.dishes.json5') ||
        path.endsWith('/collection.species.json5')
      ) {
        for (const e of entries) if (typeof e.id === 'string') itemIds.add(e.id)
      } else if (path.endsWith('/garden.species.json5')) {
        for (const s of entries) {
          if (typeof s.short !== 'string') continue
          itemIds.add(`garden:seeds_${s.short}`)
          const base = Array.isArray(s.base) ? (s.base as string[]) : []
          for (const color of base) itemIds.add(`garden:${s.short}_${color}`)
        }
      } else if (path.endsWith('/events.calendar.json5')) {
        calendar.push(...(entries as typeof calendar))
      } else if (path.endsWith('/crafting.recipes.json5')) {
        recipes.push(...(entries as typeof recipes))
      }
    }

    for (const r of recipes) {
      if (r.learned === 'card') itemIds.add(`crafting:card_${r.id.split(':').pop()}`)
    }

    const missing: string[] = []
    for (const e of calendar) {
      for (const s of e.shop ?? []) if (!itemIds.has(s.item)) missing.push(`${e.id}: shop item ${s.item}`)
      for (const d of e.decor ?? []) if (!pieceIds.has(d.piece)) missing.push(`${e.id}: decor piece ${d.piece}`)
    }
    for (const r of recipes) {
      for (const i of r.ingredients ?? []) if (i.item && !itemIds.has(i.item)) missing.push(`${r.id}: ingredient ${i.item}`)
      if (r.piece && !pieceIds.has(r.piece)) missing.push(`${r.id}: piece ${r.piece}`)
      if (r.item && !itemIds.has(r.item)) missing.push(`${r.id}: item ${r.item}`)
    }

    expect(calendar.length).toBeGreaterThan(0)
    expect(recipes.length).toBeGreaterThan(0)
    expect(missing).toEqual([])
  })

  it('every fruit tree has its fruit, its looks and a sapling; islets grow kinds there are, each its own', () => {
    const files = import.meta.glob<string>('../../../content/**/*.json5', { query: '?raw', import: 'default', eager: true })
    type Entry = {
      id: string
      tags?: string[]
      fruitItem?: string
      fruitModel?: string
      sapling?: string
      away?: boolean
      trees?: Array<{ kind: string; count: number }>
    }
    const all = (name: string) =>
      Object.entries(files)
        .filter(([path]) => path.endsWith(`/${name}.json5`))
        .flatMap(([, text]) => {
          const d = JSON5.parse(text) as Entry[] | { entries?: Entry[] }
          return Array.isArray(d) ? d : (d.entries ?? [])
        })
    const items = new Map(all('items').map((e) => [e.id, e]))
    const models = new Set(all('models').map((e) => e.id))
    const kinds = new Map(all('nature.trees').map((e) => [e.id, e]))
    const fruit = [...kinds.values()].filter((k) => k.fruitItem)
    // (the game shipped with 13 kinds of fruit tree: fewer means a file went missing)
    expect(fruit.length).toBeGreaterThanOrEqual(13)
    for (const k of fruit) {
      expect(items.get(k.fruitItem!)?.tags, k.id).toContain('core:fruits')
      expect(models.has(k.fruitModel!), k.id).toBe(true)
      expect(items.get(k.sapling!)?.tags, k.id).toContain('nature:saplings')
      // what grows only on the islets isn't sold at home
      expect(items.get(k.sapling!)!.tags!.includes('nature:away_saplings'), k.id).toBe(!!k.away)
    }
    // the islets of the route each grow a kind of their own; the far ones (sailed to on a ticket) grow those same kinds, mixed
    const places = all('expeditions.places') as Array<Entry & { ticket?: string }>
    const grown = places.filter((p) => !p.ticket).flatMap((p) => p.trees ?? [])
    expect(grown.length).toBe(3)
    expect(new Set(grown.map((x) => x.kind)).size).toBe(3)
    for (const x of grown) expect(kinds.get(x.kind)?.away, x.kind).toBe(true)
    const far = places.filter((p) => p.ticket)
    expect(far.length).toBeGreaterThanOrEqual(2)
    for (const p of far) {
      expect(items.get(p.ticket!)?.tags, p.id).toContain('expeditions:tickets')
      expect(p.trees?.length, p.id).toBeGreaterThan(0)
      for (const x of p.trees ?? []) expect(grown.some((g) => g.kind === x.kind), `${p.id}: ${x.kind}`).toBe(true)
    }
    expect(
      fruit
        .filter((k) => k.away)
        .map((k) => k.id)
        .sort(),
    ).toEqual(grown.map((x) => x.kind).sort())
  })
})

describe('ContentLoader after a plugin restarts', () => {
  it('reloads only plugin registries when engine content files did not change, and reloads all after setFiles()', () => {
    const hub = new RegistryHub()
    const blocks = hub.create<{ id: string; color: string }>('blocks', undefined, 'engine')
    const baits = hub.create<{ id: string; power: number }>('fishing:baits', undefined, 'fishing')
    const loader = new ContentLoader(hub)

    let blockChanges = 0
    blocks.onChange(() => blockChanges++)

    const files = {
      '/content/core/blocks.json5': '[{ id: "core:grass", color: "#5a9e3c" }]',
      '/content/core/fishing.baits.json5': '[{ id: "core:worm", power: 2 }]',
    }
    loader.setFiles(files)
    loader.reloadAll()
    expect(blocks.has('core:grass')).toBe(true)
    expect(baits.has('core:worm')).toBe(true)
    const changesAfterFirstLoad = blockChanges

    // Simulate plugin restart: plugin-owned registry is dropped & recreated, engine registry stays.
    hub.removeOwner('fishing')
    const baits2 = hub.create<{ id: string; power: number }>('fishing:baits', undefined, 'fishing')
    loader.reloadPluginRegistries()

    expect(baits2.has('core:worm')).toBe(true)
    expect(blocks.has('core:grass')).toBe(true)
    expect(blockChanges).toBe(changesAfterFirstLoad)

    // When mods/content change via setFiles(), reloadPluginRegistries falls back to a full reload.
    loader.setFiles({
      ...files,
      '/content/mod1/blocks.json5': '[{ id: "mod1:gold", color: "#ffd700" }]',
    })
    loader.reloadPluginRegistries()
    expect(blocks.has('mod1:gold')).toBe(true)
    expect(blockChanges).toBeGreaterThan(changesAfterFirstLoad)
  })
})
