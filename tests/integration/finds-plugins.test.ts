/**
 * Treasure, balloons and bottles as plugins: what they do when a day or a session starts in a room, and when
 * the calendar is moved back and forth. The room's world is small and is not the island (HEY-156, HEY-157).
 */
import { describe, expect, it } from 'vitest'
import balloons from '../../src/plugins/balloons'
import bottles from '../../src/plugins/bottles'
import items from '../../src/plugins/items'
import treasure from '../../src/plugins/treasure'
import { resolveLocationCoords, TreasureConfig, TreasureLocationSchema } from '../../src/plugins/treasure/state'
import { fakeGame, STAND } from '../helpers/fakeApi'
import { upgrade, type Saver } from '../helpers/saves'

type System = { id: string; run(ctx: { dt: number; time: number }): void }
const ISLAND = 128
const ROOM = 32
const HOUSE = 'house:home'

/** A game with an island of the real size, a room to walk into, saves and systems a test can reach. */
function island() {
  const g = fakeGame()
  const world = g.api.world as { sizeX: number; sizeZ: number; ground: number; height: number }
  const interiors = g.api.interiors as { current: string | null }
  const savers: Saver[] = []
  const systems: System[] = []
  const save = { hasData: false, register: (s: Saver) => void savers.push(s) }
  Object.assign(world, { sizeX: ISLAND, sizeZ: ISLAND, ground: STAND - 1, height: 16 })
  Object.assign(g.api, {
    testing: false,
    save,
    systems: { add: (s: System) => void systems.push(s) },
    // the island whatever room is open; every cell will do, unless a test says otherwise
    placement: { sizeX: ISLAND, sizeZ: ISLAND, find: (near: { x: number; z: number }) => ({ x: near.x, z: near.z, y: STAND }), mark: () => {} },
  })
  const place = (room: string | null) => {
    interiors.current = room
    world.sizeX = world.sizeZ = room ? ROOM : ISLAND
    g.events.emit('interior:changed', { id: room } as never)
  }
  return {
    ...g,
    savers,
    systems,
    save,
    place,
    /** A session starts in a place: straight in a room, as a save made there loads. */
    start: (room: string | null = null) => {
      interiors.current = room
      world.sizeX = world.sizeZ = room ? ROOM : ISLAND
      g.events.emit('session:started', { loaded: save.hasData, slot: 'test' } as never)
    },
  }
}

const SPOTS = [
  { id: 'treasure:cove_chest', title: 'Сундук', itemId: 'core:shell', offsetX: -12, offsetZ: 10 },
  { id: 'treasure:cliff_box', title: 'Шкатулка', itemId: 'core:stone', offsetX: 14, offsetZ: -2 },
].map((d) => TreasureLocationSchema.parse(d))
const MARGIN = TreasureConfig.parse({}).edgeMargin
// Where the island has them: its middle (64, 64 of 128 cells) and each spot's own offsets from it — written out,
// not asked of the code that places them
const ON_ISLAND = [
  { x: 52, z: 74 },
  { x: 78, z: 62 },
]
const onIsland = (i: number) => ON_ISLAND[i]!

describe('treasure markers (HEY-156)', () => {
  it('are counted from the middle of the place, and kept off its edges', () => {
    expect(ISLAND).toBe(128)
    expect(SPOTS.map((d) => resolveLocationCoords(d, ISLAND, ISLAND, MARGIN))).toEqual(ON_ISLAND)
    // a place too small for the offsets: no nearer the edge than the margin, on either side
    const far = TreasureLocationSchema.parse({ ...SPOTS[0]!, offsetX: -500, offsetZ: 500 })
    expect(resolveLocationCoords(far, 40, 30, 4)).toEqual({ x: 4, z: 25 })
    // (the cells of a room are others: the tests below tell a marker left at them from one on the island)
    expect(SPOTS.map((d) => resolveLocationCoords(d, ROOM, ROOM, MARGIN))).not.toEqual(ON_ISLAND)
  })

  const setup = () => {
    const g = island()
    g.load(treasure)
    for (const d of SPOTS) g.registry('treasure:locations').register(d as never, 'test')
    const markers = () =>
      [...g.entities]
        .filter((e) => e.treasureSpot)
        .map((e) => ({ id: e.treasureSpot!.locationId, x: Math.floor(e.transform!.x), z: Math.floor(e.transform!.z) }))
        .sort((a, b) => a.id.localeCompare(b.id))
    const expected = (cells = [onIsland(1), onIsland(0)]) => [
      { id: 'treasure:cliff_box', ...cells[0]! },
      { id: 'treasure:cove_chest', ...cells[1]! },
    ]
    return { g, markers, expected }
  }

  it('stand where the island has them on a new island', () => {
    const { g, markers, expected } = setup()
    g.start()
    expect(markers()).toEqual(expected())
  })

  it('wait for the island when a save without them loads in a room', () => {
    const { g, markers, expected } = setup()
    g.save.hasData = true
    g.savers[0]!.load({ discovered: {} })
    g.start(HOUSE)
    expect(markers()).toEqual([])
    g.place(null)
    expect(markers()).toEqual(expected())
  })

  it('move back to the island cells if an earlier version put them at the room’s', () => {
    const { g, markers, expected } = setup()
    for (const d of SPOTS) {
      const wrong = resolveLocationCoords(d, ROOM, ROOM, MARGIN)
      g.spawn({ transform: { x: wrong.x + 0.5, y: STAND, z: wrong.z + 0.5, rotY: 0 }, treasureSpot: { locationId: d.id } })
    }
    g.save.hasData = true
    const saver = g.savers[0]!
    saver.load(upgrade(saver, { discovered: {} }, 1))
    g.start()
    expect(markers()).toEqual(expected())
  })

  it('look for ground nearby, and stay there whatever is built around later', () => {
    const { g, markers, expected } = setup()
    const placement = g.api.placement as { find(near: { x: number; z: number }): { x: number; z: number; y: number } }
    placement.find = (near) => ({ x: near.x + 2, z: near.z - 1, y: STAND }) // the cell itself is water
    g.start()
    const moved = [onIsland(1), onIsland(0)].map((c) => ({ x: c.x + 2, z: c.z - 1 }))
    expect(markers()).toEqual(expected(moved))
    // saved, loaded, and the ground around has changed since
    const saved = JSON.parse(JSON.stringify(g.savers[0]!.save()))
    placement.find = (near) => ({ x: near.x + 5, z: near.z + 5, y: STAND })
    g.save.hasData = true
    g.savers[0]!.load(saved)
    g.start()
    expect(markers()).toEqual(expected(moved))
  })

  it('keeps what was found when an older save is read', () => {
    const { g, markers } = setup()
    const saver = g.savers[0]!
    expect(saver.version).toBe(2)
    g.save.hasData = true
    saver.load(upgrade(saver, { discovered: { 'treasure:cove_chest': { locationId: 'treasure:cove_chest', day: 3, x: 52, z: 74 } } }, 1))
    g.start()
    expect(markers().map((m) => m.id)).toEqual(['treasure:cliff_box'])
  })

  /** A treasure dug up with the shovel: what it gives lies where it was dug. */
  const dig = (g: ReturnType<typeof setup>['g'], id: string) => {
    const spot = [...g.entities].find((e) => e.treasureSpot?.locationId === id)!
    const t = spot.transform!
    g.act('treasure:dig', { actor: g.player(4), target: spot, x: Math.floor(t.x), y: STAND, z: Math.floor(t.z) })
  }
  const withPockets = () => {
    const s = setup()
    s.g.items({ id: 'core:shell' }, { id: 'core:stone' })
    s.g.load(items as never)
    return s
  }

  it('found stays found: the hole filled in, the island left and come back to, saved and loaded (HEY-56)', () => {
    const { g, markers } = withPockets()
    g.start()
    dig(g, 'treasure:cove_chest')
    expect(g.drops()).toEqual([{ id: 'core:shell', count: 1 }])
    expect(markers().map((m) => m.id)).toEqual(['treasure:cliff_box'])
    // the hole is filled in, the player goes indoors and out again
    const at = onIsland(0)
    g.events.emit('world:blockChanged', { x: at.x, y: STAND - 1, z: at.z, id: 'core:grass' } as never)
    g.place(HOUSE)
    g.place(null)
    expect(markers().map((m) => m.id)).toEqual(['treasure:cliff_box'])
    // the island saved and opened again
    const saved = JSON.parse(JSON.stringify(g.savers[0]!.save()))
    g.save.hasData = true
    g.savers[0]!.load(saved)
    g.start()
    expect(markers().map((m) => m.id)).toEqual(['treasure:cliff_box'])
    const service = g.services['treasure:service'] as { discover(id: string): unknown }
    expect(service.discover('treasure:cove_chest')).toEqual({ discovered: false, alreadyFound: true })
    expect(g.drops()).toHaveLength(1)
  })

  it('what one island found is not found on another, and is still found on coming back (HEY-56)', () => {
    const { g, markers, expected } = withPockets()
    g.start()
    dig(g, 'treasure:cove_chest')
    const islandA = JSON.parse(JSON.stringify(g.savers[0]!.save()))
    // a new island, with its treasure in the same places
    g.save.hasData = false
    g.start()
    expect(markers()).toEqual(expected())
    // and island A again
    g.save.hasData = true
    g.savers[0]!.load(islandA)
    g.start()
    expect(markers().map((m) => m.id)).toEqual(['treasure:cliff_box'])
  })
})

describe('balloons by the day (HEY-157)', () => {
  const setup = () => {
    const g = island()
    g.items({ id: 'core:shell' })
    g.load(balloons)
    g.registry('balloons:rewards').register({ id: 'balloons:r1', title: 'Подарок', itemId: 'core:shell', count: 1, weight: 1 } as never, 'test')
    const records = () => Object.keys((g.savers[0]!.save() as { records: object }).records).length
    const flying = () => [...g.entities].filter((e) => e.balloon)
    return { g, records, flying }
  }

  it('one balloon a date, however the calendar is moved', () => {
    const { g, records } = setup()
    g.start()
    g.day(101)
    expect(records()).toBe(1)
    g.day(100)
    g.day(101)
    g.day(100)
    g.day(101)
    expect(records()).toBe(2) // days 101 and 100, once each
  })

  it('a day that starts in a room sends its balloon once the player is back on the island', () => {
    const { g, records, flying } = setup()
    g.start(HOUSE)
    g.day(101)
    expect(records()).toBe(0)
    g.place(null)
    expect(records()).toBe(1)
    expect(flying()[0]!.transform!.z).toBeGreaterThan(ROOM) // across the island's middle, not the room's
    g.place(HOUSE)
    g.place(null)
    expect(records()).toBe(1)
  })

  it('a balloon in the air is not lost by walking into a room', () => {
    const { g, flying } = setup()
    g.start()
    g.day(101)
    flying()[0]!.transform!.x = 80 // past the room's width
    g.place(HOUSE)
    const drift = g.systems.find((s) => s.id === 'drift')!
    drift.run({ dt: 0.1, time: 1 })
    expect(flying()).toHaveLength(1)
    expect((g.services['balloons:service'] as { recoverable(): unknown[] }).recoverable()).toHaveLength(0)
  })

  it('remembers through a save that the day’s balloon is still to come', () => {
    const { g, records } = setup()
    g.start(HOUSE)
    g.day(101)
    const saved = JSON.parse(JSON.stringify(g.savers[0]!.save()))
    g.save.hasData = true
    g.savers[0]!.load(saved)
    g.start(HOUSE)
    g.place(null)
    expect(records()).toBe(1)
  })
})

describe('bottles by the day (HEY-157)', () => {
  const POOL = ['a', 'b', 'c'].map((k) => ({ id: `bottles:${k}`, recipeId: `crafting:${k}`, sender: 'Капа', note: 'Держи' }))
  const setup = () => {
    const g = island()
    const known = new Set<string>()
    g.services['crafting:book'] = { knows: (id: string) => known.has(id), learn: (id: string) => !!known.add(id) }
    g.load(bottles)
    for (const e of POOL) g.registry('bottles:recipes').register(e as never, 'test')
    const records = () => Object.values((g.savers[0]!.save() as { records: Record<string, { x: number; z: number }> }).records)
    return { g, records }
  }

  it('one bottle a date, however the calendar is moved', () => {
    const { g, records } = setup()
    g.start()
    g.day(101)
    g.day(100)
    g.day(101)
    g.day(100)
    g.day(101)
    expect(records()).toHaveLength(2)
  })

  it('a day that starts in a room washes its bottle up on the island, once the player is back', () => {
    const { g, records } = setup()
    g.start(HOUSE)
    g.day(101)
    expect(records()).toHaveLength(0)
    expect([...g.entities].filter((e) => e.recipeBottle)).toHaveLength(0)
    g.place(null)
    expect(records()).toHaveLength(1)
    // no sand on this flat island: the fallback cell, taken from the island's size and not the room's
    expect(records()[0]).toMatchObject({ x: 32, z: 123 }) // a quarter of the island along, five cells from its far edge
    expect([...g.entities].filter((e) => e.recipeBottle)).toHaveLength(1)
  })
})

describe('missed finds are collected from the phone, not the console (HEY-158)', () => {
  type App = { window: string; waiting(): number }
  const app = (g: ReturnType<typeof island>, id: string) => g.registry('phone:apps').get(id) as unknown as App
  const note = (g: ReturnType<typeof island>, id: string) => (g.registry('daily:sections').get(id) as unknown as { line(): { text: string } | null }).line()

  it('a missed balloon gift waits in a phone app, and the morning note says so', () => {
    const g = island()
    g.items({ id: 'core:shell' })
    g.load(balloons)
    g.registry('balloons:rewards').register({ id: 'balloons:r1', title: 'Подарок', itemId: 'core:shell', count: 1, weight: 1 } as never, 'test')
    g.start()
    expect(app(g, 'balloons:missed').window).toBe('balloons:recovery')
    expect(app(g, 'balloons:missed').waiting()).toBe(0) // nothing missed: the app is not shown
    g.day(101)
    // the balloon flew off unclaimed: a reload finds it missed
    g.savers[0]!.load(JSON.parse(JSON.stringify(g.savers[0]!.save())))
    expect(app(g, 'balloons:missed').waiting()).toBe(1)
    const text = note(g, 'balloons:missed')!.text
    expect(text).not.toMatch(/команд/)
    expect(text).toMatch(/телефон/)
  })

  it('a missed bottle waits in a phone app, and the morning note says so', () => {
    const g = island()
    g.services['crafting:book'] = { knows: () => false, learn: () => true }
    g.load(bottles)
    g.registry('bottles:recipes').register({ id: 'bottles:a', recipeId: 'crafting:a', sender: 'Капа', note: 'Держи' } as never, 'test')
    g.registry('bottles:recipes').register({ id: 'bottles:b', recipeId: 'crafting:b', sender: 'Капа', note: 'Держи' } as never, 'test')
    g.start()
    g.day(101)
    expect(app(g, 'bottles:missed').waiting()).toBe(0)
    g.day(102) // yesterday's bottle was left on the shore
    expect(app(g, 'bottles:missed').window).toBe('bottles:recovery')
    expect(app(g, 'bottles:missed').waiting()).toBe(1)
    const text = note(g, 'bottles:today')!.text
    expect(text).not.toMatch(/команд/)
    expect(text).toMatch(/телефон/)
  })
})
