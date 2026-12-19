/**
 * The projects plugin from the sign to the reward: the real plugin and the data as shipped over a small
 * beach, with real registries, hooks and events; the engine's other parts are the least that will do.
 */
import { signal } from '@preact/signals'
import JSON5 from 'json5'
import { beforeEach, describe, expect, it } from 'vitest'
import { EventBus } from '../src/engine/events/EventBus'
import { Hooks } from '../src/engine/events/Hooks'
import type { InteractionDef } from '../src/engine/interact/Interactions'
import { Registry } from '../src/engine/registry/Registry'
import type { Entity, GameEvents, GameHooks } from '../src/engine/types'
import projects from '../src/plugins/projects'
import type { ProjectState } from '../src/plugins/projects/logic'
import type { PluginApi } from '../src/sdk'
import projectData from '../content/projects/projects.projects.json5?raw'
import stageData from '../content/projects/projects.stages.json5?raw'

/** Answers anything with more of itself. */
const nothing: never = new Proxy(function () {}, {
  get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : k === Symbol.iterator ? () => [][Symbol.iterator]() : nothing),
  apply: () => nothing,
}) as never

const W = 40
const D = 12
const STAND = 5
const TRAIL = 'projects:shore_trail'

/** As `garden` has them: a colour that has to be bred is not a wild one. */
const TAGS: Record<string, string[]> = { 'garden:tulip': ['garden:flowers', 'garden:wild'], 'garden:tulip_blue': ['garden:flowers'] }

interface Win {
  id: string
  component(): { props: { give(project: string, accept: number): void } }
}

/** Grass to the north, three rows of sand, the sea. */
function island() {
  const hooks = new Hooks<GameHooks>()
  const events = new EventBus<GameEvents>()
  const registries: Record<string, Registry<{ id: string }>> = {}
  const registry = (name: string) => (registries[name] ??= new Registry<{ id: string }>(name))
  for (const id of ['core:stick', 'core:shell', 'core:wood', 'core:stone', 'nature:iron', 'garden:tulip', 'garden:tulip_blue', 'decor:stone_lantern_default'])
    registry('items').register({ id, name: id, tags: TAGS[id] ?? [] } as never, 'x')
  registry('blocks').register({ id: 'core:sand', tags: ['core:beach'] } as never, 'x')

  const grid = new Map<string, string>()
  const rowOf = (z: number) => (z < 6 ? 'core:grass' : z < 9 ? 'core:sand' : 'core:water')
  for (let x = 0; x < W; x++) for (let z = 0; z < D; z++) grid.set(`${x},${STAND - 1},${z}`, rowOf(z))
  const entities = new Set<Entity>()
  const cellOf = (e: Entity) => `${Math.floor(e.transform!.x)},${Math.floor(e.transform!.z)}`
  const at = (x: number, z: number) => [...entities].find((e) => e.transform && cellOf(e) === `${x},${z}`)
  const world = {
    sizeX: W,
    sizeZ: D,
    seed: 7,
    AIR: 'air',
    getBlock: (x: number, y: number, z: number) => grid.get(`${x},${y},${z}`) ?? 'air',
    setBlock: (x: number, y: number, z: number, id: string) => !!grid.set(`${x},${y},${z}`, id),
    surfaceY: () => STAND,
    blockerAt: (x: number, z: number) => [...entities].find((e) => e.blocker && cellOf(e) === `${x},${z}`),
  }
  const dry = (x: number, z: number) => x >= 0 && x < W && z >= 0 && z < 9
  /** Columns no path leads to: a rock between them and the rest. */
  const far = { from: W }
  const fits = (x: number, z: number) => (dry(x, z) && x < far.from && !at(x, z) ? STAND : null)
  const spawn = (c: Entity) => (entities.add(c), c)

  const me = spawn({ player: {}, transform: { x: 20.5, y: STAND, z: 2.5, rotY: 0 } } as unknown as Entity)
  const pockets: Array<{ id: string; count: number }> = []
  let room = Infinity
  const bells = signal(0)
  const given: string[] = []
  const inventory = {
    of: () => ({ slots: pockets }),
    add: (_a: Entity, id: string, n: number) => {
      const fit = Math.min(n, room)
      if (fit) pockets.push({ id, count: fit })
      given.push(id)
      return n - fit
    },
    remove: (_a: Entity, id: string, n: number) => {
      let todo = n
      for (const s of pockets) {
        if (s.id !== id) continue
        const taken = Math.min(s.count, todo)
        s.count -= taken
        todo -= taken
      }
      return n - todo
    },
    spawnDrop: (id: string, n: number, x: number, y: number, z: number) =>
      spawn({ item: { id, count: n }, transform: { x, y, z, rotY: 0 } } as unknown as Entity),
  }
  const scene = signal<string | null>(null)
  const played: string[] = []
  const services: Record<string, unknown> = {
    'items:inventory': inventory,
    'economy:wallet': {
      bells,
      add: (n: number) => void (bells.value += n),
      spend: (n: number) => bells.value >= n && ((bells.value -= n), true),
    },
    'scenes:play': { current: scene, play: (id: string) => (played.push(id), Promise.resolve({ skipped: false })) },
    'decor:pieces': {
      get: () => ({ model: 'm' }),
      place: (piece: string, variant: string, x: number, z: number, rotY = 0) =>
        fits(x, z) === null
          ? null
          : spawn({ decor: { piece, variant }, blocker: { w: 1, d: 1 }, transform: { x: x + 0.5, y: STAND, z: z + 0.5, rotY } } as Entity),
    },
    'terrain:water': { kindAt: (_x: number, z: number) => (z >= 9 ? 'sea' : null) },
    'villagers:bond': { ids: () => ['villagers:a', 'villagers:b', 'villagers:c'], def: (id: string) => ({ name: id }) },
  }
  const modal = signal(false)
  const inside = { current: null as string | null, outdoors: true }
  const claims = new Set<string>()
  const systems: Array<{ id: string; run(c: { dt: number }): void }> = []
  const windows: Win[] = []
  let command!: { run(args: string[]): unknown }
  const save = { hasData: false }
  let saver!: { save(): unknown; load(d: never): void }
  const own: Record<string, unknown> = {
    id: 'projects',
    config: { define: (schema: { parse(v: unknown): unknown }) => schema.parse({}) },
    engineConfig: { placement: { edge: 0, clearance: 1, step: 1 } },
    createRegistry: (name: string) => registry(name),
    registry,
    components: { define: () => {} },
    placement: {
      mark: () => {},
      clear: () => {},
      fits,
      relax: (f: (fit: typeof fits) => unknown) => f(fits),
      find: (n: { x: number; z: number }) => ({ ...n, y: STAND }),
    },
    entities: {
      world: {
        // follows what comes and goes, as the engine's queries do
        with: (...keys: string[]) => ({ [Symbol.iterator]: () => [...entities].filter((e) => keys.every((k) => k in e))[Symbol.iterator]() }),
        addComponent: (e: Entity, k: string, v: unknown) => Object.assign(e, { [k]: v }),
      },
      spawn,
      despawn: (e: Entity) => entities.delete(e),
    },
    services: { provide: (n: string, v: unknown) => (services[n] = v), get: (n: string) => services[n], has: (n: string) => n in services },
    save: { ...save, register: (s: never) => (saver = s), saveNow: () => Promise.resolve() },
    time: { hour: 12, dayIndex: 3, claim: (k: string) => !claims.has(k) && !!claims.add(k) },
    ui: new Proxy({ modalOpen: modal, cinema: signal(false), window: (w: Win) => windows.push(w) }, { get: (o, k) => (k in o ? o[k as never] : nothing) }),
    systems: { add: (s: never) => systems.push(s) },
    interiors: inside,
    commands: { register: (c: never) => (command = c) },
    events,
    hooks,
    world,
  }
  projects.setup!(new Proxy(own, { get: (o, k) => (k in o ? o[k as string] : nothing) }) as unknown as PluginApi)
  for (const p of (JSON5.parse(projectData) as { entries: [] }).entries) registry('projects:projects').register(p, 'x')
  for (const s of (JSON5.parse(stageData) as { entries: [] }).entries) registry('projects:stages').register(s, 'x')

  const start = () => events.emit('session:started', {} as never)
  const props = (part?: string) => [...entities].filter((e) => e.projectProp && (!part || e.projectProp.part === part))
  const read = () => {
    const ctx = { target: props('sign')[0], actor: me } as never
    ;(registry('interactions').get('projects:sign') as unknown as InteractionDef).run(ctx)
  }
  return {
    ...{
      far,
      registry,
      services,
      events,
      hooks,
      world,
      grid,
      entities,
      me,
      pockets,
      bells,
      given,
      scene,
      played,
      modal,
      inside,
      claims,
      start,
      props,
      read,
      spawn,
      at,
    },
    full: () => void (room = 0),
    state: () => (saver.save() as { projects: Record<string, ProjectState> }).projects[TRAIL]!,
    command: (args: string[]) => command.run(args),
    /** The button in the window: the n-th kind of help of the stage. */
    give: (n: number) => windows[0]!.component().props.give(TRAIL, n),
    talk: (id: string) => events.emit('villagers:talked', { id } as never),
    tick: () => systems.forEach((s) => inside.outdoors && s.run({ dt: 1 })),
    out: () => ((inside.current = null), (inside.outdoors = true), events.emit('interior:changed', { id: null } as never)),
    in: () => ((inside.current = 'house'), (inside.outdoors = false), events.emit('interior:changed', { id: 'house' } as never)),
    saved: () => JSON.parse(JSON.stringify(saver.save())) as never,
    load: (d: never) => (((own.save as typeof save).hasData = true), saver.load(d)),
    deck: () => [...grid].filter(([, b]) => b === 'projects:boardwalk').map(([k]) => k),
  }
}

let i: ReturnType<typeof island>
beforeEach(() => {
  i = island()
  i.start()
})
const put = (id: string, count: number) => i.pockets.push({ id, count })
const left = (id: string) => i.pockets.filter((s) => s.id === id).reduce((n, s) => n + s.count, 0)

describe('the sign and what one gives', () => {
  it('stands beside the trail that was chosen, once', () => {
    expect(i.state().route).toHaveLength(24)
    expect(i.props('sign')).toHaveLength(1)
    const { x, z } = i.props('sign')[0]!.transform!
    expect(i.state().route).not.toContainEqual({ x: Math.floor(x), z: Math.floor(z) })
    i.start()
    i.out()
    expect(i.props('sign')).toHaveLength(1)
  })
  it('goes where one can walk to', () => {
    i = island()
    for (let z = 0; z < 9; z++) i.spawn({ blocker: { w: 1, d: 1 }, transform: { x: 12.5, y: STAND, z: z + 0.5, rotY: 0 } } as Entity)
    i.far.from = 12
    i.start()
    expect(i.state().route.length).toBeGreaterThan(8)
    expect(i.state().route.every((c) => c.x < 12)).toBe(true)
    expect(i.props('sign')[0]!.transform!.x).toBeLessThan(12)
  })
  it('begins when the sign is read: what was said before does not count', () => {
    i.talk('villagers:a')
    expect(i.state()).toMatchObject({ started: false, given: 0 })
    i.read()
    i.talk('villagers:a')
    i.talk('villagers:a')
    expect(i.state()).toMatchObject({ started: true, given: 10, helpers: ['villagers:a'] })
  })
  it('takes only what the stage still needs', () => {
    i.read()
    put('core:stick', 4)
    put('core:stick', 30)
    i.give(0)
    expect(left('core:stick')).toBe(19)
    expect(i.state()).toMatchObject({ stage: 1, given: 0 })
  })
  it('takes whistles by the hundred, and a tag from whatever answers to it', () => {
    i.read()
    i.talk('villagers:a')
    i.talk('villagers:b')
    i.talk('villagers:c')
    i.bells.value = 250
    i.give(2)
    expect(i.bells.value).toBe(50)
    expect(i.state()).toMatchObject({ stage: 1, given: 4 })
  })
  it('goes on from a save', () => {
    i.read()
    i.talk('villagers:a')
    const d = i.saved()
    const route = i.state().route
    i = island()
    i.load(d)
    i.start()
    expect(i.state()).toMatchObject({ started: true, given: 10, helpers: ['villagers:a'], route })
  })
})

/** Fills the stage that is on with its first kind of help (sticks, wood, wood, shells). */
const FIRST = ['core:stick', 'core:wood', 'core:wood', 'core:shell']
const fill = () => {
  put(FIRST[i.state().stage]!, 99)
  i.give(0)
}
const key = (c: { x: number; z: number }) => `${c.x},${STAND - 1},${c.z}`

describe('what a filled stage brings', () => {
  beforeEach(() => i.read())

  it('appears at once, with its scene: stakes, then a deck all along, then benches and lamps', () => {
    fill()
    i.tick()
    expect(i.played).toEqual(['projects:shore_markers'])
    expect(i.props('marker').length).toBeGreaterThan(3)
    expect(i.deck()).toEqual([])
    fill()
    i.tick()
    expect(i.props('marker')).toEqual([])
    const deck = i.deck()
    expect(i.state().route.every((c) => deck.includes(key(c)))).toBe(true)
    // wide enough to be seen: the ground is drawn softly, one row of cells would drown in the sand
    expect(deck.length).toBeGreaterThan(i.state().route.length * 1.5)
    fill()
    i.tick()
    expect(i.props('bench').length).toBeGreaterThan(1)
    expect(i.props('lamp').length).toBeGreaterThan(2)
    for (const e of i.props()) expect(i.deck()).not.toContain(key({ x: Math.floor(e.transform!.x), z: Math.floor(e.transform!.z) }))
    expect(i.state()).toMatchObject({ stage: 3, shown: 3 })
  })
  it('waits while a window is open, a scene plays or the player is indoors', () => {
    i.modal.value = true
    fill()
    i.tick()
    i.modal.value = false
    i.scene.value = 'some:scene'
    i.tick()
    i.scene.value = null
    i.in()
    i.tick()
    expect(i.state()).toMatchObject({ stage: 1, shown: 0 })
    expect(i.played).toEqual([])
    i.out()
    i.tick()
    expect(i.state().shown).toBe(1)
    expect(i.played).toHaveLength(1)
  })
  it('keeps off what the player put on the way, but not off the player; the gap closes when it is gone', () => {
    fill()
    i.tick()
    const [a, b] = [i.state().route[10]!, i.state().route[15]!]
    const rug = i.spawn({ decor: { piece: 'rug', variant: 'x' }, transform: { x: a.x + 0.5, y: STAND, z: a.z + 0.5, rotY: 0 } } as Entity)
    Object.assign(i.me.transform!, { x: b.x + 0.5, z: b.z + 0.5 })
    fill()
    i.tick()
    expect(i.deck()).not.toContain(key(a))
    expect(i.deck()).toContain(key(b))
    expect(i.entities.has(rug)).toBe(true)
    i.entities.delete(rug)
    i.out()
    expect(i.deck()).toContain(key(a))
  })
  it("is the island's: not to be taken or pushed", () => {
    fill()
    i.tick()
    fill()
    i.tick()
    fill()
    i.tick()
    const [bench] = i.props('bench')
    const mine = { decor: { piece: 'decor:bench', variant: 'x' } } as Entity
    expect(i.hooks.run('decor:fixed', false, { entity: bench! })).toBe(true)
    expect(i.hooks.run('decor:fixed', false, { entity: mine })).toBe(false)
  })
  it('follows what the data say each stage builds, whatever its number', () => {
    const stages = i.registry('projects:stages') as unknown as { all(): Array<{ order: number; build: string }>; get(id: string): { build: string } }
    const kinds = ['deck', 'furnish', 'open', 'markers']
    ;[...stages.all()].sort((a, b) => a.order - b.order).forEach((s, n) => (s.build = kinds[n]!))
    const next = () => (fill(), i.tick())
    next()
    expect(i.deck().length).toBeGreaterThan(24)
    expect(i.props('bench')).toEqual([])
    next()
    const benches = i.props('bench').length
    expect(benches).toBeGreaterThan(1)
    expect(i.props('lamp').length).toBeGreaterThan(2)
    expect(i.props('sign')).toHaveLength(1)
    next()
    expect(i.props('sign')).toHaveLength(2)
    next()
    expect(i.props('marker').length).toBeGreaterThan(2)
    // what came before stays, and the far sign comes once
    expect(i.props('bench')).toHaveLength(benches)
    expect(i.props('sign')).toHaveLength(2)
  })
  it('asks only for common flowers: a colour that was bred stays in the pocket', () => {
    for (let n = 0; n < 3; n++) (fill(), i.tick())
    put('garden:tulip_blue', 5)
    put('garden:tulip', 2)
    i.give(1)
    expect(left('garden:tulip_blue')).toBe(5)
    expect(left('garden:tulip')).toBe(0)
    expect(i.state().given).toBe(6)
  })
  it('leaves the ways down to a narrow beach open', () => {
    i = island()
    // two rows of sand between the sea and a thicket, with paths one cell wide through it
    const path = (x: number) => x % 2 === 0
    const bush = (x: number, z: number) => i.spawn({ blocker: { w: 1, d: 1 }, transform: { x: x + 0.5, y: STAND, z: z + 0.5, rotY: 0 } } as Entity)
    for (let x = 0; x < W; x++) {
      bush(x, 8)
      if (!path(x)) for (let z = 0; z < 6; z++) bush(x, z)
    }
    i.start()
    i.read()
    for (let n = 0; n < 4; n++) {
      fill()
      i.tick()
      // from the first path down to the sand and up every other one
      const seen = new Set(['0,0'])
      for (const c of seen) {
        const [x, z] = c.split(',').map(Number) as [number, number]
        for (const [dx, dz] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ] as const)
          if (x + dx >= 0 && x + dx < W && z + dz >= 0 && z + dz < 9 && !i.world.blockerAt(x + dx, z + dz)) seen.add(`${x + dx},${z + dz}`)
      }
      for (let x = 0; x < W; x += 2) expect(seen.has(`${x},0`), `stage ${n + 1}, path at ${x}`).toBe(true)
    }
  })
  it('rewards once, also when the game was closed before the last scene', () => {
    for (let n = 0; n < 3; n++) {
      fill()
      i.tick()
    }
    fill()
    expect(i.bells.value).toBe(0)
    const d = i.saved()
    const { grid, entities } = i
    i = island()
    i.load(d)
    for (const [k, v] of grid) i.grid.set(k, v)
    for (const e of entities) if (e.projectProp) i.entities.add(e)
    i.start()
    const furniture = i.props().length
    i.tick()
    expect(i.state()).toMatchObject({ stage: 4, shown: 4 })
    expect(i.bells.value).toBe(5000)
    expect(left('decor:stone_lantern_default')).toBe(1)
    expect(i.props('sign')).toHaveLength(2)
    i.start()
    i.out()
    i.tick()
    expect(i.bells.value).toBe(5000)
    expect(i.props()).toHaveLength(furniture + 1)
    expect(i.played).toEqual(['projects:shore_open'])
  })
  it('leaves the reward at the feet when the pockets are full', () => {
    for (let n = 0; n < 4; n++) {
      fill()
      if (n === 3) i.full()
      i.tick()
    }
    expect([...i.entities].some((e) => e.item?.id === 'decor:stone_lantern_default')).toBe(true)
  })
})

describe('the island and the trail', () => {
  const NEIGHBOURS = ['villagers:a', 'villagers:b', 'villagers:c']
  const doing = (id: string, hour: number, what = 'wander') => i.hooks.run('villagers:activity', what, { id, hour })
  const spot = (id: string) => i.hooks.run('villagers:spot', null, { id })
  const all = () => {
    i.read()
    for (let n = 0; n < 4; n++) {
      fill()
      i.tick()
    }
  }

  it('has a few neighbours stroll there in the evening once it is open', () => {
    expect(NEIGHBOURS.filter((id) => doing(id, 18) === 'own')).toEqual([])
    all()
    const out = NEIGHBOURS.filter((id) => doing(id, 18) === 'own')
    expect(out).toHaveLength(2)
    const places = out.map((id) => spot(id)!)
    for (const p of places) expect(i.state().route).toContainEqual({ x: Math.floor(p.x), z: Math.floor(p.z) })
    expect(places[0]).not.toEqual(places[1])
    expect(NEIGHBOURS.filter((id) => doing(id, 12) === 'own')).toEqual([])
  })
  it('calls out those who sit at home awake, but not while the player may be visiting them', () => {
    all()
    i.in()
    expect(NEIGHBOURS.map((id) => doing(id, 18, 'home'))).toEqual(['home', 'home', 'home'])
    i.out()
    const out = NEIGHBOURS.filter((id) => doing(id, 18, 'home') === 'own')
    expect(out).toHaveLength(2)
    // who is out already stays out
    i.in()
    expect(NEIGHBOURS.filter((id) => doing(id, 18, 'home') === 'own')).toEqual(out)
  })
  it('leaves those who sleep or have a place of their own', () => {
    all()
    expect(NEIGHBOURS.map((id) => doing(id, 18, 'sleep'))).toEqual(['sleep', 'sleep', 'sleep'])
    // `stories` answered first: that neighbour goes to their own place, by day and in the evening
    for (const id of NEIGHBOURS) {
      doing(id, 18, 'own')
      expect(spot(id)).toBeNull()
    }
  })
  it('is on the map and in the morning note until it is done', () => {
    const mark = i.registry('minimap:marks').get('projects:sign') as unknown as { always?: boolean; places(): unknown[] }
    // one is sent there: seen through the fog of a beach nobody has been to
    expect(mark.always).toBe(true)
    const note = i.registry('daily:sections').get('projects:today') as unknown as { line(): { text: string } | null }
    expect(mark.places()).toHaveLength(1)
    const before = note.line()!.text
    i.read()
    expect(note.line()!.text).not.toBe(before)
    for (let n = 0; n < 4; n++) {
      fill()
      i.tick()
    }
    expect(mark.places()).toEqual([])
    expect(note.line()).toBeNull()
  })
  it('tells other plugins how far it is', () => {
    const progress = () => (i.services['projects:progress'] as { all(): unknown }).all()
    expect(progress()).toEqual([{ id: TRAIL, stage: 0, stages: 4, done: false }])
    all()
    expect(progress()).toEqual([{ id: TRAIL, stage: 4, stages: 4, done: true }])
  })
  it('can be driven from the console', () => {
    i.command(['fill'])
    i.tick()
    expect(i.state()).toMatchObject({ started: true, stage: 1, shown: 1 })
    i.command(['go'])
    const sign = i.props('sign')[0]!.transform!
    expect(Math.hypot(i.me.transform!.x - sign.x, i.me.transform!.z - sign.z)).toBeLessThanOrEqual(1.5)
    i.command(['reset'])
    expect(i.state()).toMatchObject({ started: false, stage: 0, shown: 0 })
    expect(i.props()).toHaveLength(1)
  })
})
