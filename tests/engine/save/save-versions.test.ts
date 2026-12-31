import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { Entities } from '../../../src/engine/ecs/Entities'
import { EventBus } from '../../../src/engine/events/EventBus'
import { setLocale } from '../../../src/engine/i18n/i18n'
import { Hooks } from '../../../src/engine/events/Hooks'
import { Registry } from '../../../src/engine/registry/Registry'
import { restoreEntities } from '../../../src/engine/save/codec'
import { SAVE_FORMAT, type SaveData, type SaveMeta } from '../../../src/engine/save/format'
import { migrateSave } from '../../../src/engine/save/migrations'
import { SaveService } from '../../../src/engine/save/SaveService'
import { checkMigrations, migrateData } from '../../../src/engine/save/versions'
import { BACKUP_SLOT, extraIslands, ISLAND_SLOT, keepBackup } from '../../../src/engine/session/oneIsland'
import { unreadNotice } from '../../../src/engine/session/SessionManager'
import { MemoryStorage } from '../../../src/engine/save/storage'
import { VoxelWorld } from '../../../src/engine/world/VoxelWorld'

const meta = { slot: 's', name: 'n', createdAt: 0, savedAt: 0, playTime: 0, seed: 1, gameVersion: 't' } as SaveMeta
const entities = () => new Entities(new Registry('prefabs') as never, new EventBus() as never, new Hooks() as never)
const world = () => {
  const w = new VoxelWorld()
  w.reset(1, 1, 4)
  return w
}
const quiet = () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'log').mockImplementation(() => {})
}

describe('saved data moves up a version at a time', () => {
  it('goes through every step in turn, from whichever version it was written in', () => {
    const steps = { 1: (d: unknown) => `${d as string}>2`, 2: (d: unknown) => `${d as string}>3` }
    expect(migrateData('x', 'v1', 1, 3, steps)).toBe('v1>2>3')
    expect(migrateData('x', 'v2', 2, 3, steps)).toBe('v2>3')
    expect(migrateData('x', 'v3', 3, 3, steps)).toBe('v3')
  })

  it('refuses data newer than the code that reads it', () => {
    expect(() => migrateData('"bees"', {}, 4, 3, {})).toThrow(/"bees".*newer version \(4\).*\(3\)/)
  })

  it('a version without the step to it is said when declared, with what to write', () => {
    expect(() => checkMigrations('Saver "bees"', 3, { 2: (d) => d })).toThrow(/Saver "bees" is version 3.*no migration from 1.*1: \(data\)/)
    expect(() => checkMigrations('x', 1, undefined)).not.toThrow()
    expect(() => checkMigrations('x', 0, undefined)).toThrow(/whole number/)
    const s = new SaveService()
    expect(() => s.register('bees', { version: 2, save: () => 0, load: () => {} }, 'bees')).toThrow(/no migration from 1/)
    expect(() => entities().define('hive', 'bees', undefined, { version: 2 })).toThrow(/Component "hive".*no migration from 1/)
  })
})

describe('what a plugin could not read stays in the save', () => {
  it('data newer than the plugin, or that fails its schema, is written back as it was — not what the plugin starts with', () => {
    quiet()
    const s = new SaveService()
    let honey: unknown = 'fresh'
    s.register('bees', { version: 1, save: () => honey, load: (d) => void (honey = d) }, 'bees')
    let count = { n: 0 }
    s.register('ants', { version: 1, schema: z.object({ n: z.number() }), save: () => count, load: (d) => void (count = d as { n: number }) }, 'ants')
    const failed = s.loadPlugins({ bees: { version: 2, data: 'from the future' }, ants: { version: 1, data: { n: 'many' } } })
    expect(failed.map((f) => [f.key, f.owner])).toEqual([
      ['bees', 'bees'],
      ['ants', 'ants'],
    ])
    expect(failed[0]!.reason).toMatch(/newer version \(2\)/)
    expect(honey).toBe('fresh')
    expect(count).toEqual({ n: 0 })
    expect(s.hasLoaded('bees')).toBe(false)
    const out = s.collect(meta, world(), {}, entities())
    expect(out.plugins.bees).toEqual({ version: 2, data: 'from the future' })
    expect(out.plugins.ants).toEqual({ version: 1, data: { n: 'many' } })
    // a new island forgets it
    s.reset()
    expect(s.collect(meta, world(), {}, entities()).plugins.bees).toEqual({ version: 1, data: 'fresh' })
  })

  it('a schema hands the plugin its data in the shape it declares', () => {
    const s = new SaveService()
    let got: unknown
    s.register(
      'ants',
      {
        version: 2,
        migrations: { 1: (d) => ({ n: d }) },
        schema: z.object({ n: z.number(), queen: z.boolean().default(true) }),
        save: () => got,
        load: (d) => void (got = d),
      },
      'ants',
    )
    expect(s.loadPlugins({ ants: { version: 1, data: 7 } })).toEqual([])
    expect(got).toEqual({ n: 7, queen: true })
  })

  it('plugins get their data in the order they registered, whatever order the file has', () => {
    const s = new SaveService()
    const order: string[] = []
    for (const key of ['items', 'shop', 'quests']) s.register(key, { version: 1, save: () => 0, load: () => void order.push(key) }, key)
    s.loadPlugins({ quests: { version: 1, data: 0 }, items: { version: 1, data: 0 }, shop: { version: 1, data: 0 } })
    expect(order).toEqual(['items', 'shop', 'quests'])
  })

  it('the player is told which plugins and how many things', () => {
    const text = unreadNotice(
      [
        { key: 'bees', owner: 'bees', reason: '' },
        { key: 'bees:hives', owner: 'bees', reason: '' },
      ],
      3,
    )
    // each plugin once, however many of its savers failed
    expect(text).toContain('не прочитались данные: bees;')
    expect(text).toContain('не восстановилось предметов и жителей: 3)')
    expect(unreadNotice([], 2)).toContain('(не восстановилось предметов и жителей: 2)')
    // only what a plugin could not read is held back from saving
    expect(text).toContain('не сохраняется')
    expect(unreadNotice([], 2)).not.toContain('не сохраняется')
    expect(unreadNotice([], 0, ['ants', 'bees'])).toMatch(/не запустились: ants, bees\).*не сохраняется/)
  })

  it('…in the language they play in', () => {
    setLocale('en')
    const text = unreadNotice([{ key: 'bees', owner: 'bees', reason: '' }], 2, ['ants'])
    setLocale('ru')
    expect(text).not.toMatch(/[а-яё]/i)
    expect(text).toMatch(/data not read: bees; did not start: ants; .*: 2\)/)
  })
})

describe('the island as it was read is kept beside it', () => {
  it('one copy, listed with the other islands, and the island itself is not touched', async () => {
    const storage = new MemoryStorage()
    const island = {
      format: SAVE_FORMAT,
      meta: { ...meta, slot: ISLAND_SLOT, name: 'Дом' },
      world: {},
      entities: [],
      components: {},
      plugins: { bees: { version: 2, data: 'x' } },
    } as unknown as SaveData
    await storage.write(island)
    await keepBackup(storage, island)
    await keepBackup(storage, { ...island, plugins: { bees: { version: 3, data: 'y' } } })
    const others = await extraIslands(storage)
    expect(others.map((m) => [m.slot, m.name])).toEqual([[BACKUP_SLOT, 'Дом']])
    expect((await storage.read(BACKUP_SLOT))!.plugins.bees).toEqual({ version: 3, data: 'y' })
    expect((await storage.read(ISLAND_SLOT))!.meta.name).toBe('Дом')
  })
})

describe('a component that was renamed', () => {
  it('comes back under its new name, with the version it was written in', () => {
    const ents = entities()
    ents.define('bees:hive', 'bees', z.object({ jars: z.number() }), {
      was: ['beehive'],
      version: 2,
      migrations: { 1: (d) => ({ jars: (d as { n: number }).n }) },
    })
    expect(
      restoreEntities([{ components: { uid: 1, beehive: { n: 4 } } }, { components: { uid: 2, 'bees:hive': { jars: 1 } } }], ents, { 'bees:hive': 2 }),
    ).toEqual([])
    expect([...ents.world.entities].map((e) => (e as unknown as Record<string, unknown>)['bees:hive'])).toEqual([{ jars: 4 }, { jars: 1 }])
    expect((ents.world.entities[0] as unknown as Record<string, unknown>).beehive).toBeUndefined()
  })

  it('an old name somebody else has now stays theirs', () => {
    const ents = entities()
    ents.define('beehive', 'wasps', z.object({ n: z.number() }))
    ents.define('bees:hive', 'bees', z.object({ jars: z.number() }), { was: ['beehive'] })
    expect(restoreEntities([{ components: { uid: 1, beehive: { n: 4 } } }], ents)).toEqual([])
    expect((ents.world.entities[0] as unknown as Record<string, unknown>).beehive).toEqual({ n: 4 })
  })
})

describe('components of entities have versions', () => {
  const hive = (ents: Entities, version: number) =>
    ents.define('hive', 'bees', z.object({ honey: z.number(), frames: z.number() }), {
      version,
      migrations: { 1: (d) => ({ honey: (d as { jars: number }).jars * 2 }), 2: (d) => ({ ...(d as object), frames: 8 }) },
    })

  it('an entity of an older save comes back with its component brought up to date', () => {
    const ents = entities()
    hive(ents, 3)
    // the save's table says version 2; a save without the entry means the first
    expect(restoreEntities([{ components: { uid: 1, hive: { honey: 5 } } }], ents, { hive: 2 })).toEqual([])
    expect(restoreEntities([{ components: { uid: 2, hive: { jars: 3 } } }], ents, {})).toEqual([])
    const got = [...ents.world.entities].map((e) => (e as unknown as { hive: unknown }).hive)
    expect(got).toEqual([
      { honey: 5, frames: 8 },
      { honey: 6, frames: 8 },
    ])
  })

  it('the save says which version each component is written in, and keeps the word of mods that are off', () => {
    const ents = entities()
    hive(ents, 3)
    ents.define('plain', 'bees', z.object({}))
    ents.define('glow', 'bees', undefined, { persistent: false })
    const s = new SaveService()
    s.keepComponentVersions({ hive: 2, 'wasps:nest': 4 }, ents)
    expect(s.collect(meta, world(), {}, ents).components).toEqual({ model: 6, hive: 3, 'wasps:nest': 4 })
    s.reset()
    expect(s.collect(meta, world(), {}, ents).components).toEqual({ model: 6, hive: 3 })
  })

  it('one that will not come up (newer than the plugin, or a step throws) is kept as it was written, with its versions', () => {
    quiet()
    const ents = entities()
    hive(ents, 3)
    const future = { components: { uid: 7, hive: { honey: 1, frames: 2, wax: 9 } } }
    const lost = restoreEntities([future, { components: { uid: 8, hive: null } }], ents, { hive: 4 })
    expect(lost).toEqual([
      { ...future, versions: { uid: 1, hive: 4 } },
      { components: { uid: 8, hive: null }, versions: { uid: 1, hive: 4 } },
    ])
    expect(ents.world.entities).toHaveLength(0)
    // written into a save whose table now says 3, it still says 4 of itself — and is read by that next time
    const s = new SaveService()
    s.keepEntities(lost)
    const out = s.collect(meta, world(), {}, ents)
    expect(out.components).toEqual({ model: 6, hive: 3 })
    expect(out.entities).toEqual(lost)
    const newer = entities()
    newer.define('hive', 'bees', z.object({ honey: z.number(), frames: z.number(), wax: z.number() }), {
      version: 4,
      migrations: { 1: (d) => d, 2: (d) => d, 3: (d) => ({ ...(d as object), wax: 0 }) },
    })
    expect(restoreEntities([out.entities[0]!], newer, out.components)).toEqual([])
    expect((newer.world.entities[0] as unknown as { hive: unknown }).hive).toEqual({ honey: 1, frames: 2, wax: 9 })
  })

  it('a save from before components had versions gets an empty table', () => {
    const old = { format: 3, meta, world: { config: {} }, entities: [], plugins: {} } as unknown as SaveData
    const now = migrateSave(old)
    expect(now.format).toBe(SAVE_FORMAT)
    expect(now.components).toEqual({})
  })
})
