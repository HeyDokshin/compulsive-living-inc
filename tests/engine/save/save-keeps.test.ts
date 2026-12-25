/** What a save holds stays in it: whoever changes what it was given, fails to start, or cannot read it after a reload. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { Entities } from '../../../src/engine/ecs/Entities'
import { EventBus } from '../../../src/engine/events/EventBus'
import { Hooks } from '../../../src/engine/events/Hooks'
import { Registry } from '../../../src/engine/registry/Registry'
import { restoreEntities } from '../../../src/engine/save/codec'
import type { SaveMeta } from '../../../src/engine/save/format'
import { SaveService } from '../../../src/engine/save/SaveService'
import { VoxelWorld } from '../../../src/engine/world/VoxelWorld'

const entities = () => new Entities(new Registry('prefabs') as never, new EventBus() as never, new Hooks() as never)
const collect = (s: SaveService, ents = entities()) => {
  const w = new VoxelWorld()
  w.reset(1, 1, 4)
  return s.collect({ slot: 's' } as SaveMeta, w, {}, ents)
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'log').mockImplementation(() => {})
})

describe('what was read stays as it was read', () => {
  it('a plugin keeps and changes what it is given: the save it came from does not change with it', () => {
    const s = new SaveService()
    let hives: Record<string, number> = {}
    s.register('bees', { version: 1, save: () => hives, load: (d) => void (hives = d as typeof hives) }, 'bees')
    const file = { bees: { version: 1, data: { oak: 1, lime: 2 } } }
    s.loadPlugins(file)
    delete hives.oak
    expect(file.bees.data).toEqual({ oak: 1, lime: 2 })
    expect(collect(s).plugins.bees!.data).toEqual({ lime: 2 })
  })

  it('a step that changes the data and then throws leaves what is kept whole', () => {
    const s = new SaveService()
    const halfway = (d: unknown) => {
      delete (d as { honey?: number }).honey
      throw new Error('halfway')
    }
    s.register('bees', { version: 2, save: () => 'fresh', load: () => {}, migrations: { 1: halfway } }, 'bees')
    expect(s.loadPlugins({ bees: { version: 1, data: { honey: 7 } } })).toHaveLength(1)
    expect(collect(s).plugins.bees).toEqual({ version: 1, data: { honey: 7 } })
  })
})

describe('a plugin that read its data and then failed to start', () => {
  const load = (s: SaveService, data: unknown, version = 1) => {
    const off = s.register('bees', { version: 1, save: () => 0, load: () => {} }, 'bees')
    s.loadPlugins({ bees: { version, data } })
    off() // its start() threw: all it had registered is undone
  }

  it('its data is written back, whether it could be read or not', () => {
    const s = new SaveService()
    load(s, { honey: 77 })
    expect(collect(s).plugins.bees).toEqual({ version: 1, data: { honey: 77 } })
    expect(collect(s).plugins.bees).toEqual({ version: 1, data: { honey: 77 } }) // and the next time
    load(s, 'from the future', 9)
    expect(collect(s).plugins.bees).toEqual({ version: 9, data: 'from the future' })
    s.reset()
    expect(collect(s).plugins.bees).toBeUndefined() // a new island has none of it
  })

  it('a reload with its code put right hands the data back', () => {
    const s = new SaveService()
    load(s, { honey: 77 })
    let got: unknown
    const snap = s.snapshot()
    s.register('bees', { version: 1, save: () => got, load: (d) => void (got = d) }, 'bees')
    s.restore(snap, ['bees'])
    expect(got).toEqual({ honey: 77 })
  })

  it('its components keep the version they are in: the next load does not bring them up a second time', () => {
    const tenfold = { version: 2, migrations: { 1: (h: unknown) => ({ jars: (h as { jars: number }).jars * 10 }) } }
    const ents = entities()
    const off = [ents.define('hive', 'bees', z.object({ jars: z.number() }), tenfold), ents.define('buzz', 'bees', undefined, { persistent: false })]
    const s = new SaveService()
    s.keepComponentVersions({ hive: 2 }, ents)
    restoreEntities([{ components: { uid: 1, hive: { jars: 7 } } }], ents, { hive: 2 })
    ents.spawn({ uid: 2, buzz: { loud: true } } as never)
    for (const undo of off) undo()
    const out = collect(s, ents)
    expect(out.components.hive).toBe(2)
    // …and what was never for saving still is not
    expect(out.entities).toEqual([{ components: { uid: 1, hive: { jars: 7 } } }, { components: { uid: 2 } }])
    const next = entities()
    next.define('hive', 'bees', z.object({ jars: z.number() }), tenfold)
    restoreEntities(out.entities, next, out.components)
    expect((next.world.entities[0] as unknown as { hive: unknown }).hive).toEqual({ jars: 7 })
    // the next island knows nothing of it
    ents.clear()
    expect(collect(s, ents).components.hive).toBeUndefined()
  })
})

describe('a plugin that defines its components in a newer version and then fails to set up', () => {
  const Hive = z.object({ jars: z.number() })
  const tenfold = { version: 2, migrations: { 1: (h: unknown) => ({ jars: (h as { jars: number }).jars * 10 }) } }
  const saved = [{ components: { uid: 1, hive: { jars: 7 } } }]
  /** Loaded into a game where the plugin is put right. */
  const next = (out: ReturnType<typeof collect>) => {
    const ents = entities()
    ents.define('hive', 'bees', Hive, tenfold)
    expect(restoreEntities(out.entities, ents, out.components)).toEqual([])
    return (ents.world.entities[0] as unknown as { hive: unknown }).hive
  }

  it('the save says of the old data that it is old: the plugin put right brings it up', () => {
    const ents = entities()
    ents.define('hive', 'bees', Hive, tenfold)() // its setup() threw, before there was an entity
    const s = new SaveService()
    s.keepComponentVersions({}, ents)
    restoreEntities(saved, ents, {})
    const out = collect(s, ents)
    expect(out.components.hive).toBeUndefined()
    expect(next(out)).toEqual({ jars: 70 })
  })

  it('…and of data newer than the plugin that it is newer', () => {
    const ents = entities()
    ents.define('hive', 'bees', Hive, tenfold)()
    const s = new SaveService()
    s.keepComponentVersions({ hive: 3 }, ents)
    restoreEntities(saved, ents, { hive: 3 })
    expect(collect(s, ents).components.hive).toBe(3)
  })

  it('on a reload of its code, the entities go by the definition they were made with', () => {
    const ents = entities()
    const s = new SaveService()
    const off = ents.define('hive', 'bees', Hive)
    restoreEntities(saved, ents, {})
    off()
    ents.define('hive', 'bees', Hive, tenfold)()
    const out = collect(s, ents)
    expect(out.components.hive).toBeUndefined()
    expect(next(out)).toEqual({ jars: 70 })
  })
})

describe('data that cannot be read back after a reload of the code', () => {
  const throwing = { 1: () => { throw new Error('typo') } } // prettier-ignore

  it('stays in the save, and the next reload with the step put right reads it', () => {
    const s = new SaveService()
    let honey: unknown = 77
    const saver = { save: () => honey, load: (d: unknown) => void (honey = d) }
    let off = s.register('bees', { version: 1, ...saver }, 'bees')
    let snap = s.snapshot()
    off()
    honey = 'fresh'
    off = s.register('bees', { version: 2, ...saver, migrations: throwing }, 'bees')
    s.restore(snap, ['bees'])
    expect(collect(s).plugins.bees).toEqual({ version: 1, data: 77 })
    snap = s.snapshot()
    off()
    s.register('bees', { version: 2, ...saver, migrations: { 1: (d) => ({ jars: d }) } }, 'bees')
    s.restore(snap, ['bees'])
    expect(honey).toEqual({ jars: 77 })
    honey = { jars: 78 }
    expect(collect(s).plugins.bees).toEqual({ version: 2, data: { jars: 78 } })
  })

  it('what could not be read when the island was loaded is not taken for what the plugin made up since', () => {
    const s = new SaveService()
    s.register('bees', { version: 1, save: () => 'fresh', load: () => {} }, 'bees')
    s.loadPlugins({ bees: { version: 9, data: 'real' } })
    s.restore(s.snapshot(), ['bees'])
    expect(collect(s).plugins.bees).toEqual({ version: 9, data: 'real' })
  })
})
