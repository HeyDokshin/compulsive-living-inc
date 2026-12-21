import { describe, expect, it, vi } from 'vitest'
import { Entities } from '../../../src/engine/ecs/Entities'
import { EventBus } from '../../../src/engine/events/EventBus'
import { Hooks } from '../../../src/engine/events/Hooks'
import { Registry } from '../../../src/engine/registry/Registry'
import { Blockers } from '../../../src/engine/world/Blockers'
import { fromCorner, Interiors, legacyCorners, originOf, ROOM_STRIDE, roomChunks, ROOMS_FROM } from '../../../src/engine/world/Interiors'
import { VoxelWorld } from '../../../src/engine/world/VoxelWorld'
import { WorldService } from '../../../src/engine/world/WorldService'
import { Walking } from '../../../src/engine/world/land/walk'
import type { BlockDef, GameEvents, GameHooks, PrefabDef } from '../../../src/engine/types'
import type { WorldGenStep } from '../../../src/engine/world/WorldGen'

describe('Hooks', () => {
  it('taps may come and go while a hook runs', () => {
    const h = new Hooks<{ x: { value: number; ctx: null } }>()
    const off: Array<() => void> = []
    off.push(h.tap('x', (v) => (off[1]!(), v + 1)))
    off.push(h.tap('x', (v) => v + 10))
    expect(h.run('x', 0, null)).toBe(11) // this run still sees both
    expect(h.run('x', 0, null)).toBe(1)
    off[0]!()
    expect(h.run('x', 0, null)).toBe(0)
  })
})

describe('Blockers', () => {
  it('finds a building from any cell, also after it moved', () => {
    const ents = new Entities(new Registry<PrefabDef>('prefabs'), new EventBus<GameEvents>(), new Hooks<GameHooks>())
    const b = new Blockers(ents)
    const e = ents.spawn({ transform: { x: 5, y: 2, z: 5, rotY: 0 }, blocker: { w: 2, d: 2, h: 3 } })
    expect(b.at(4, 4)).toBe(e)
    expect(b.at(5, 5)).toBe(e)
    expect(b.at(6, 5)).toBeUndefined()
    expect(b.isBlocked(4, 3, 5)).toBe(true)
    expect(b.isBlocked(4, 9, 5)).toBe(false)
    e.transform!.x = 12
    b.update(e)
    expect(b.at(4, 4)).toBeUndefined()
    expect(b.at(11, 4)).toBe(e)
  })
})

describe('Interiors', () => {
  it('puts each room in a world of its own, far off the island, and finds rooms by point', () => {
    const i = new Interiors()
    const a = i.area('a:one')
    const b = i.area('a:two')
    expect(a.x).toBeGreaterThanOrEqual(ROOMS_FROM)
    expect(b.x).toBeGreaterThan(a.x + a.w) // side by side, never overlapping
    expect(i.area('a:one')).toEqual(a)
    expect(i.roomAt(b.x + 1, b.z + 1)).toBe('a:two')
    expect(i.roomAt(a.x + 1, a.z + 1)).toBe('a:one')
    expect(i.roomAt(120, 3)).toBeNull() // the island
    const j = new Interiors()
    j.load(i.save())
    expect(j.area('a:two')).toEqual(b)
    expect(originOf(0).x).toBe(ROOMS_FROM)
  })

  it('moves old corner rooms into their own worlds', () => {
    const corners = legacyCorners({ current: null, slots: { 'a:house': 1 } }, 8, 8)
    expect(corners).toEqual([{ id: 'a:house', box: { x: 112, z: 0, w: 16, d: 16 } }])
    const area = new Interiors().area('a:house')
    expect(fromCorner(corners[0]!.box, area, 112 + 5.5, 7.5)).toEqual({ x: area.x + 5.5, z: area.z + 7.5 })
  })

  it('keeps the rooms where plugins found them when a save comes in', () => {
    const i = new Interiors()
    const house = i.area('a:house') // plugins ask while loading…
    i.load({ current: null }) // …an old save without room numbers changes nothing
    expect(i.area('a:house')).toEqual(house)
    i.load({ current: null, rooms: { 'a:museum': 0 } }) // a save that put another room there
    expect(i.area('a:museum').x).toBe(house.x)
    expect(i.area('a:house').x).not.toBe(house.x)
  })

  it('sizes a room world to its room, never past its place and never moving old rooms', () => {
    const i = new Interiors()
    const small = i.area('a:small')
    i.setSize('a:hall', 30, 22)
    const hall = i.area('a:hall')
    expect([hall.w, hall.d]).toEqual([30, 22])
    expect(i.chunks('a:hall')).toBe(3)
    expect(i.chunks('a:small')).toBe(2)
    expect(hall.x - small.x).toBe(ROOM_STRIDE) // the usual stride: saved furniture stays where it was
    expect(hall.x + hall.w).toBeLessThanOrEqual(originOf(1).x + ROOM_STRIDE)
    expect(i.roomAt(hall.x + 28, hall.z + 20)).toBe('a:hall')
    i.setSize('a:huge', 200, 200)
    expect(i.area('a:huge').w).toBe(48)
    expect(roomChunks(48, 10)).toBe(4)
  })

  it('keeps the way back to the island when going from room to room', () => {
    const i = new Interiors()
    i.enter('a:one', { x: 1, y: 2, z: 3, rotY: 0 })
    i.enter('a:two', { x: 9, y: 9, z: 9, rotY: 0 })
    expect(i.exit()).toEqual({ x: 1, y: 2, z: 3, rotY: 0 })
  })
})

describe('WorldService', () => {
  it('regenerates when steps changed — unless the island must stay', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    const steps = new Registry<WorldGenStep>('worldgen')
    const run = vi.fn()
    const add = () => steps.register({ id: 't:step', order: 1, run: () => run() } as WorldGenStep, 'test')
    add()
    const w = new WorldService(
      { seed: 1, chunksX: 1, chunksZ: 1, height: 8 } as never,
      new Registry<BlockDef>('blocks'),
      steps,
      new EventBus<GameEvents>(),
      new Hooks<GameHooks>(),
    )
    await w.regenerate()
    steps.removeOwner('test')
    add() // the same step from reloaded code
    w.acceptSteps()
    expect(await w.regenerateIfStepsChanged()).toBe(false)
    expect(run).toHaveBeenCalledTimes(1)
    steps.removeOwner('test')
    add()
    expect(await w.regenerateIfStepsChanged()).toBe(true)
  })
})

describe('furniture', () => {
  it('stands in the way like a block, and the space on it is for things, not feet', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const blocks = new Registry<BlockDef>('blocks')
    blocks.register({ id: 't:floor', color: '#fff', solid: true } as BlockDef, 'test')
    blocks.register({ id: 't:table', color: '#fff', solid: true, furniture: true } as BlockDef, 'test')
    const w = new WorldService(
      { seed: 1, chunksX: 1, chunksZ: 1, height: 8 } as never,
      blocks,
      new Registry<WorldGenStep>('worldgen'),
      new EventBus<GameEvents>(),
      new Hooks<GameHooks>(),
    )
    await w.regenerate()
    for (let x = 0; x < 8; x++) w.setBlock(x, 0, 4, 't:floor')
    w.setBlock(4, 1, 4, 't:table') // a table across the way
    w.setBlock(6, 1, 4, 't:floor') // and a step of ground further on
    expect(w.isSolid(4, 1, 4) && w.isFurniture(4, 1, 4)).toBe(true)
    expect(w.isFurniture(6, 1, 4)).toBe(false)
    // the engine's answer to `movement:blocked`: the cell on top of furniture is taken
    const ground = { top: (x: number, z: number) => w.surfaceY(x, z), thing: (x: number, z: number, y: number) => (w.isFurniture(x, y - 1, z) ? 0 : -1) }
    const walk = new Walking(ground, { radius: 0.3, step: 1, drop: 1 })
    const body = { x: 3.5, y: 1, z: 4.5 }
    for (let i = 0; i < 20; i++) walk.move(body, 0.1, 0)
    // walked up to the table, not onto it
    expect(body.x).toBeLessThan(3.75)
    // the same step of ground is climbed as before
    const hill = { x: 5.5, y: 1, z: 4.5 }
    for (let i = 0; i < 10; i++) walk.move(hill, 0.1, 0)
    expect(walk.floorAt(hill.x, hill.z)).toBe(2)
  })
})

describe('VoxelWorld origin', () => {
  it('answers in world coordinates wherever the world lies', () => {
    const v = new VoxelWorld()
    v.reset(2, 2, 8)
    v.setOrigin(2048, 2048)
    expect(v.inBounds(0, 0, 0)).toBe(false)
    expect(v.inBounds(2048, 0, 2048)).toBe(true)
    expect(v.setId(2050, 1, 2060, 'a:stone')).toBe(true)
    expect(v.getId(2050, 1, 2060)).toBe('a:stone')
    expect(v.get(2, 1, 12)).toBe(0)
    expect(v.surfaceY(2050, 2060)).toBe(2)
  })
})

describe('DisposableStack', async () => {
  const { DisposableStack } = await import('../../../src/engine/util/disposables')

  it('removes disposers when invoked early and avoids double disposal', () => {
    const stack = new DisposableStack()
    let a = 0
    let b = 0
    const offA = stack.add(() => a++)
    stack.add(() => b++)

    offA()
    offA()
    expect(a).toBe(1)
    expect(b).toBe(0)

    stack.dispose()
    expect(a).toBe(1)
    expect(b).toBe(1)
  })
})

describe('Interiors', () => {
  it('resolves rooms in O(1) across normal and oversized layouts, rejects out-of-band X/Z, and preserves indices across save/load/reset', () => {
    const interiors = new Interiors()
    interiors.setSize('hall', 40, 40)
    const aOrigin = interiors.origin('a')
    const bOrigin = interiors.origin('b')
    const hallOrigin = interiors.origin('hall')

    expect(aOrigin).toEqual(originOf(0))
    expect(bOrigin).toEqual(originOf(1))
    expect(hallOrigin).toEqual(originOf(2))
    expect(interiors.chunks('hall')).toBe(roomChunks(40, 40))

    // Rejects when either coordinate is below ROOMS_FROM (not only when both are).
    expect(interiors.roomAt(0, 0)).toBeNull()
    expect(interiors.roomAt(aOrigin.x + 2, 10)).toBeNull()
    expect(interiors.roomAt(10, aOrigin.z + 2)).toBeNull()

    // Resolves each room within its chunk bounds and returns null just past its extent.
    const aBounds = interiors.bounds('a')
    const hallBounds = interiors.bounds('hall')
    expect(interiors.roomAt(aBounds.x, aBounds.z)).toBe('a')
    expect(interiors.roomAt(aBounds.x + aBounds.w - 1, aBounds.z + aBounds.d - 1)).toBe('a')
    expect(interiors.roomAt(aBounds.x + aBounds.w, aBounds.z)).toBeNull()
    expect(interiors.roomAt(aBounds.x, aBounds.z + aBounds.d)).toBeNull()
    expect(interiors.roomAt(bOrigin.x + 5, bOrigin.z + 5)).toBe('b')
    expect(interiors.roomAt(hallBounds.x + hallBounds.w - 1, hallBounds.z + hallBounds.d - 1)).toBe('hall')
    expect(interiors.roomAt(ROOMS_FROM + 99 * ROOM_STRIDE + 1, ROOMS_FROM + 1)).toBeNull()

    const saved = interiors.save()
    interiors.reset()
    expect(interiors.roomAt(aOrigin.x + 2, aOrigin.z + 2)).toBeNull()

    // Pre-existing room number assigned before load keeps a free slot while saved rooms restore their indices.
    expect(interiors.origin('latecomer')).toEqual(originOf(0))
    interiors.load(saved)
    expect(interiors.roomAt(aOrigin.x + 2, aOrigin.z + 2)).toBe('a')
    expect(interiors.roomAt(bOrigin.x + 2, bOrigin.z + 2)).toBe('b')
    expect(interiors.roomAt(hallOrigin.x + hallBounds.w - 1, hallOrigin.z + hallBounds.d - 1)).toBe('hall')
    expect(interiors.origin('latecomer')).toEqual(originOf(3))
    expect(interiors.roomAt(originOf(3).x + 2, originOf(3).z + 2)).toBe('latecomer')
  })
})

describe('ContentLoader startup cache', async () => {
  const { RegistryHub } = await import('../../../src/engine/registry/RegistryHub')
  const { ContentLoader } = await import('../../../src/engine/content/ContentLoader')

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
