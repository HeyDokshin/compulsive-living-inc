import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { decodeWorld, encodeWorld, restoreEntities, rleDecode, rleEncode, saveFromJson, saveToJson, serializeEntities } from '../../../src/engine/save/codec'
import { SaveService } from '../../../src/engine/save/SaveService'
import { MemoryStorage } from '../../../src/engine/save/storage'
import { migrateSave } from '../../../src/engine/save/migrations'
import { SAVE_FORMAT, type SaveData } from '../../../src/engine/save/format'
import { BACKUP_SLOT, ISLAND_SLOT, backupName, extraIslands, keepBackup, settleIsland, swapIsland } from '../../../src/engine/session/oneIsland'
import { VoxelWorld } from '../../../src/engine/world/VoxelWorld'
import { Entities } from '../../../src/engine/ecs/Entities'
import { Registry } from '../../../src/engine/registry/Registry'
import { EventBus } from '../../../src/engine/events/EventBus'
import { Hooks } from '../../../src/engine/events/Hooks'
import type { GameEvents, GameHooks, PrefabDef } from '../../../src/engine/types'

const entities = () => new Entities(new Registry<PrefabDef>('prefabs'), new EventBus<GameEvents>(), new Hooks<GameHooks>())
const meta = { slot: 'slot1', name: 'Test', createdAt: 1, savedAt: 2, playTime: 3, seed: 42, gameVersion: 't' }

describe('save codec', () => {
  it('run-length encodes and decodes', () => {
    const data = new Uint16Array([0, 0, 0, 5, 5, 1, 0, 0])
    const rle = rleEncode(data)
    expect([...rle]).toEqual([0, 3, 5, 2, 1, 1, 0, 2])
    const out = new Uint16Array(8)
    rleDecode(rle, out)
    expect([...out]).toEqual([...data])
    expect(() => rleDecode(rle, new Uint16Array(9))).toThrow(/mismatch/)
  })

  it('round-trips voxels through ids, even when palette numbers differ', () => {
    const a = new VoxelWorld()
    a.palette.num('t:sand')
    a.reset(2, 2, 8)
    a.setId(3, 2, 5, 't:grass')
    a.setId(20, 7, 30, 't:water')
    const saved = encodeWorld(a, { seed: 1 })
    expect(saved.voxels.length).toBeLessThan(40) // mostly air → tiny

    const b = new VoxelWorld()
    b.palette.num('t:water') // different numbering in the new session
    b.palette.num('t:grass')
    b.reset(2, 2, 8)
    decodeWorld(saved, b)
    expect(b.getId(3, 2, 5)).toBe('t:grass')
    expect(b.getId(20, 7, 30)).toBe('t:water')
    expect(b.getId(0, 0, 0)).toBe('air')
  })

  it('saves persistent components only, restores uids, keeps unknown components', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const src = entities()
    src.define('pocket', 'test', z.object({ n: z.number() }))
    src.spawn({ name: 'a', transform: { x: 1, y: 2, z: 3, rotY: 0 }, view: {} as never } as never)
    const e2 = src.spawn({ pocket: { n: 7 }, mystery: { from: 'removed mod' } } as never)
    const saved = serializeEntities(src)
    expect(saved).toHaveLength(2)
    expect(saved[0]!.components.view).toBeUndefined()

    const dst = entities()
    dst.define('pocket', 'test', z.object({ n: z.number() }))
    expect(restoreEntities(saved, dst)).toEqual([])
    const restored = dst.world.entities[1]!
    expect(restored.uid).toBe(e2.uid)
    expect((restored as Record<string, unknown>).mystery).toEqual({ from: 'removed mod' })
    expect(dst.spawn({ name: 'new' }).uid).toBe(3) // continues after restored uids
  })

  it('exports to JSON and back (typed arrays as base64)', () => {
    const data = { voxels: new Uint32Array([1, 2, 3, 4000000000]), n: 1 }
    const back = saveFromJson<typeof data>(saveToJson(data))
    expect(back.voxels).toBeInstanceOf(Uint32Array)
    expect([...back.voxels]).toEqual([1, 2, 3, 4000000000])
  })
})

describe('SaveService', () => {
  it('collects plugin data, migrates old versions, keeps data of missing plugins', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    const world = new VoxelWorld()
    world.reset(1, 1, 4)
    const ents = entities()

    const v1 = new SaveService()
    let holes = [[1, 2]]
    v1.register('tools', { version: 1, save: () => holes, load: (d) => void (holes = d as number[][]) }, 'tools')
    v1.register('gone', { version: 1, save: () => ({ secret: 1 }), load: () => {} }, 'gone')
    const data = v1.collect(meta, world, { seed: 42 }, ents)
    const storage = new MemoryStorage()
    await storage.write(data)
    expect((await storage.list())[0]!.slot).toBe('slot1')

    // Next version of the game: "tools" now stores objects; "gone" plugin was removed.
    const v2 = new SaveService()
    let loaded: unknown
    v2.register(
      'tools',
      {
        version: 2,
        save: () => loaded,
        load: (d) => void (loaded = d),
        migrations: { 1: (d) => (d as number[][]).map(([x, z]) => ({ x, z })) },
      },
      'tools',
    )
    const failed = v2.loadPlugins((await storage.read('slot1'))!.plugins)
    expect(failed).toEqual([])
    expect(loaded).toEqual([{ x: 1, z: 2 }])
    const again = v2.collect(meta, world, {}, ents)
    expect(again.plugins.gone).toEqual({ version: 1, data: { secret: 1 } }) // not lost
    expect(again.plugins.tools!.version).toBe(2)
  })

  it('keeps what can not be read or written, instead of losing it', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const world = new VoxelWorld()
    world.reset(1, 1, 4)
    const ents = entities()
    ents.define('pocket', 'test', z.object({ n: z.number() }))
    const s = new SaveService()
    // an entity whose component changed shape, a saver that can't read its data, one that can't write
    const odd = { components: { uid: 9, pocket: { n: 'seven' } } }
    s.keepEntities(restoreEntities([odd, { components: { pocket: { n: 1 } } }], ents))
    s.register(
      'picky',
      {
        version: 1,
        save: () => 'fresh',
        load: () => {
          throw new Error('what is this')
        },
      },
      'picky',
    )
    let broken = false
    s.register(
      'shaky',
      {
        version: 1,
        save: () => {
          if (broken) throw new Error('oops')
          return 'new'
        },
        load: () => {},
      },
      'shaky',
    )
    expect(s.loadPlugins({ picky: { version: 1, data: 'old' }, shaky: { version: 1, data: 'before' } }).map((f) => f.key)).toEqual(['picky'])
    broken = true
    const out = s.collect(meta, world, {}, ents)
    expect(out.entities).toHaveLength(2)
    expect(out.entities).toContainEqual({ ...odd, versions: { uid: 1, pocket: 1 } })
    // what the picky one made up in its place is not written over what it could not read
    expect(out.plugins.picky).toEqual({ version: 1, data: 'old' })
    expect(out.plugins.shaky).toEqual({ version: 1, data: 'before' })
    s.reset()
    expect(s.collect(meta, world, {}, ents).entities).toHaveLength(1)
  })

  it('a plugin that fails to come back after a reload gets its data when it does', () => {
    const world = new VoxelWorld()
    world.reset(1, 1, 4)
    const s = new SaveService()
    const off = s.register('hives', { version: 1, save: () => 'honey', load: () => {} }, 'hives')
    const snap = s.snapshot()
    off() // unloaded; its new code throws in setup
    s.restore(snap, [])
    expect(s.collect(meta, world, {}, entities()).plugins.hives).toEqual({ version: 1, data: 'honey' })
    let got: unknown
    s.register('hives', { version: 1, save: () => got, load: (d) => void (got = d) }, 'hives')
    s.restore(s.snapshot(), ['other']) // somebody else reloads: not ours yet
    s.restore({}, ['hives'])
    expect(got).toBe('honey')
  })

  it('tracks loadedKeys across named savers and SaveService.restore()', () => {
    const s = new SaveService()
    let restored = 0
    s.register('shop:stock', { version: 1, save: () => ({ n: restored }), load: (d) => void (restored = (d as { n: number }).n) }, 'shop')
    s.restore({ 'shop:stock': { version: 1, data: { n: 42 }, owner: 'shop' } }, ['shop'])
    expect(restored).toBe(42)
    expect(s.hasLoaded('shop')).toBe(true)
    expect(s.hasLoaded('other')).toBe(false)
  })

  it('refuses newer save formats and passes current ones through', () => {
    const d = { format: SAVE_FORMAT } as SaveData
    expect(migrateSave(d)).toBe(d)
    expect(() => migrateSave({ format: SAVE_FORMAT + 1 } as SaveData)).toThrow(/newer/)
  })

  it('keeps islands from before world levels one block above the sea', () => {
    const old = { format: 1, world: { config: { seed: 5 } } } as unknown as SaveData
    expect(migrateSave(old).world.config).toEqual({ tier: 1, ground: 9, sea: 8, seed: 5 })
    // the mattock is the big shovel now, wherever it lies
    const bag = {
      format: 2,
      world: { config: {} },
      entities: [{ components: { inventory: [{ id: 'landscaping:mattock', count: 1 }] } }],
      plugins: {},
    } as unknown as SaveData
    expect(migrateSave(bag).entities).toEqual([{ components: { inventory: [{ id: 'landscaping:big_shovel', count: 1 }] } }])
    expect(migrateSave(old).format).toBe(SAVE_FORMAT)
  })
})

describe('one island: saves of the many-island versions', () => {
  const island = (slot: string, name: string, savedAt: number) =>
    ({ format: SAVE_FORMAT, meta: { ...meta, slot, name, savedAt }, world: {}, entities: [], plugins: {} }) as unknown as SaveData

  it('keeps an island that is already in its place, and lists the others', async () => {
    const s = new MemoryStorage()
    await s.write(island(ISLAND_SLOT, 'Home', 5))
    await s.write(island('slot2', 'Old', 9))
    expect(await settleIsland(s)).toBeNull()
    expect((await s.read(ISLAND_SLOT))!.meta.name).toBe('Home')
    expect((await extraIslands(s)).map((m) => m.name)).toEqual(['Old'])
  })

  it('moves the newest old island into the empty place, keeping the rest', async () => {
    const s = new MemoryStorage()
    await s.write(island('slot2', 'Older', 3))
    await s.write(island('slot3', 'Newest', 8))
    expect(await settleIsland(s)).toBe('Newest')
    expect((await s.read(ISLAND_SLOT))!.meta).toMatchObject({ name: 'Newest', slot: ISLAND_SLOT })
    expect(await s.read('slot3')).toBeNull()
    expect((await extraIslands(s)).map((m) => m.slot)).toEqual(['slot2'])
    expect(await settleIsland(s)).toBeNull() // once
  })

  it('does nothing without saves', async () => {
    const s = new MemoryStorage()
    expect(await settleIsland(s)).toBeNull()
    expect(await s.list()).toEqual([])
  })

  it('swapping an old island in trades places: nothing is lost', async () => {
    const s = new MemoryStorage()
    await s.write(island(ISLAND_SLOT, 'Home', 5))
    await s.write(island('slot2', 'Old', 9))
    await swapIsland(s, 'slot2')
    expect((await s.read(ISLAND_SLOT))!.meta).toMatchObject({ name: 'Old', slot: ISLAND_SLOT })
    expect((await s.read('slot2'))!.meta).toMatchObject({ name: 'Home', slot: 'slot2' })
    await expect(swapIsland(s, 'slot5')).rejects.toThrow(/empty/)
  })

  it('swapping writes both or neither: a storage that gives up halfway has not lost the island played now', async () => {
    const s = new MemoryStorage()
    await s.write(island(ISLAND_SLOT, 'Home', 5))
    await s.write(island('slot2', 'Old', 9))
    let left = 1 // the disk is full after one more
    const full = Object.assign(Object.create(s) as MemoryStorage, {
      write: (...saves: SaveData[]) => (left-- > 0 ? s.write(...(saves as [SaveData])) : Promise.reject(new Error('full'))),
    })
    await swapIsland(full, 'slot2').catch(() => {})
    expect((await s.list()).map((m) => m.name).sort()).toEqual(['Home', 'Old'])
  })

  it('the island traded for its copy gets a place of its own: the next copy does not go over it', async () => {
    const s = new MemoryStorage()
    const played = { ...island(ISLAND_SLOT, 'Home', 5), plugins: { bees: { version: 9, data: 'x' } } }
    await keepBackup(s, played)
    await s.write({ ...played, meta: { ...played.meta, playTime: 36000 } })
    await s.write({ ...island(`island-${played.meta.savedAt}`, 'In its way', 1) })
    await swapIsland(s, BACKUP_SLOT)
    const now = (await s.read(ISLAND_SLOT))!
    expect(now.meta).toMatchObject({ name: 'Home', playTime: 3 })
    expect(await s.read(BACKUP_SLOT)).toBeNull()
    await keepBackup(s, now) // it is loaded, and the same part of it is not read
    expect((await extraIslands(s)).map((m) => [m.name, m.playTime]).sort()).toEqual([
      ['Home', 3],
      ['Home', 36000],
      ['In its way', 3],
    ])
  })

  it('a copy does not go over an island that stands in its place and is further along (left there by an older version)', async () => {
    const s = new MemoryStorage()
    const home = island(ISLAND_SLOT, 'Home', 5)
    await s.write({ ...home, meta: { ...home.meta, slot: BACKUP_SLOT, playTime: 36000 } })
    await keepBackup(s, home)
    expect((await s.read(BACKUP_SLOT))!.meta.playTime).toBe(3)
    expect((await extraIslands(s)).map((m) => m.playTime).sort((a, b) => a - b)).toEqual([3, 36000])
  })

  it('the note older versions put into the name of a copy goes when it is played', async () => {
    const s = new MemoryStorage()
    await s.write(island(ISLAND_SLOT, 'Home', 5))
    await s.write(island(BACKUP_SLOT, 'Home (копия до загрузки) (копия до загрузки)', 4))
    await swapIsland(s, BACKUP_SLOT)
    expect((await s.read(ISLAND_SLOT))!.meta.name).toBe('Home')
    await s.remove(ISLAND_SLOT)
    await s.write(island(BACKUP_SLOT, 'Newest (копия до загрузки)', 99))
    expect(await settleIsland(s)).toBe('Newest')
    expect((await s.read(ISLAND_SLOT))!.meta.name).toBe('Newest')
  })

  it('names a downloaded copy after the island and the day', () => {
    expect(backupName({ name: 'Мой остров', savedAt: new Date(2026, 11, 9).getTime() })).toBe('compulsive-living-Мой-остров-2026-12-09.json')
    expect(backupName({ name: ' / ', savedAt: new Date(2026, 0, 2).getTime() })).toBe('compulsive-living-island-2026-01-02.json')
  })
})
