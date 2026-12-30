/**
 * The projects plugin from the sign to the reward: the real plugin and the data as shipped over a small
 * beach, with real registries, hooks and events; the engine's other parts are the least that will do.
 */
import { signal } from '@preact/signals'
import JSON5 from 'json5'
import { beforeEach, describe, expect, it } from 'vitest'
import { Deeds } from '../../../src/engine/deeds/Deeds'
import { EventBus } from '../../../src/engine/events/EventBus'
import { Hooks } from '../../../src/engine/events/Hooks'
import type { InteractionDef } from '../../../src/engine/interact/Interactions'
import { Registry } from '../../../src/engine/registry/Registry'
import type { Entity, GameEvents, GameHooks } from '../../../src/engine/types'
import projects from '../../../src/plugins/projects'
import type { ProjectState } from '../../../src/plugins/projects/logic'
import type { News } from '../../../src/plugins/scenes'
import { findPath, type Cell, type PluginApi } from '../../../src/sdk'
import { fakeControl, fakeQuery, nothing, STAND } from '../../helpers/fakeApi'
import projectData from '../../../content/projects/projects.projects.json5?raw'
import stageData from '../../../content/projects/projects.stages.json5?raw'

const W = 40
const D = 18
const TRAIL = 'projects:shore_trail'

/** The projects and their stages as shipped: what a test expects of a stage or a reward is read from here. */
const DEFS = (
  JSON5.parse(projectData) as { entries: Array<{ id: string; length: number; picture: string; reward: { bells: number; items: Array<{ item: string }> } }> }
).entries
const STAGES = (
  JSON5.parse(stageData) as { entries: Array<{ project: string; order: number; need: number; accepts: Array<{ do: string; per: number; worth: number }> }> }
).entries
const def = (project = TRAIL) => DEFS.find((d) => d.id === project)!
/** The stage of a project that is on after `done` of them (0: the first). */
const stage = (done: number, project = TRAIL) => STAGES.filter((s) => s.project === project).sort((a, b) => a.order - b.order)[done]!
/** What all the rewards come to. */
const ALL_BELLS = DEFS.reduce((n, d) => n + d.reward.bells, 0)

/** As `garden` has them: a colour that has to be bred is not a wild one. */
const TAGS: Record<string, string[]> = { 'garden:tulip': ['garden:flowers', 'garden:wild'], 'garden:tulip_blue': ['garden:flowers'] }

interface Win {
  id: string
  component(): { props: { choices: { id: string }[]; select(p: { id: string }): void; give(project: string, accept: number): void } }
}

/** Grass to the north, three rows of sand, the sea. */
function island(seed = 7) {
  const hooks = new Hooks<GameHooks>()
  const events = new EventBus<GameEvents>()
  const deeds = new Deeds({ has: () => false, get: () => undefined as never })
  const registries: Record<string, Registry<{ id: string }>> = {}
  const registry = (name: string) => (registries[name] ??= new Registry<{ id: string }>(name))
  for (const id of [
    'core:stick',
    'core:shell',
    'core:wood',
    'core:stone',
    'nature:iron',
    'garden:tulip',
    'garden:tulip_blue',
    'decor:stone_lantern_default',
    'decor:bench_white',
    'decor:bench_blue',
    'decor:bench_mint',
  ])
    registry('items').register({ id, name: id, tags: TAGS[id] ?? [] } as never, 'x')
  registry('blocks').register({ id: 'core:grass', tags: ['core:grassland'] } as never, 'x')
  registry('blocks').register({ id: 'core:sand', tags: ['core:beach'] } as never, 'x')

  registry('blocks').register({ id: 'core:water', tags: ['core:liquid'] } as never, 'x')
  const grid = new Map<string, string>()
  const rowOf = (z: number) => (z < 6 ? 'core:grass' : z < 9 ? 'core:sand' : 'core:water')
  for (let x = 0; x < W; x++) for (let z = 0; z < D; z++) grid.set(`${x},${STAND - 1},${z}`, rowOf(z))
  const entities = new Set<Entity>()
  const cellOf = (e: Entity) => `${Math.floor(e.transform!.x)},${Math.floor(e.transform!.z)}`
  const at = (x: number, z: number) => [...entities].find((e) => e.transform && cellOf(e) === `${x},${z}`)
  const world = {
    sizeX: W,
    sizeZ: D,
    seed,
    AIR: 'air',
    getBlock: (x: number, y: number, z: number) => grid.get(`${x},${y},${z}`) ?? 'air',
    setBlock: (x: number, y: number, z: number, id: string) => !!grid.set(`${x},${y},${z}`, id),
    surfaceY: (x: number, z: number) => (grid.get(`${x},${STAND - 1},${z}`) === 'core:water' ? STAND - 1 : STAND),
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
  const news: News[] = []
  const tellers: Array<() => void> = []
  const services: Record<string, unknown> = {
    'items:inventory': inventory,
    'economy:wallet': {
      bells,
      add: (n: number) => void (bells.value += n),
      spend: (n: number) => bells.value >= n && ((bells.value -= n), true),
    },
    'scenes:play': {
      current: scene,
      tell: (n: News) => (played.push(n.script), news.push(n), new Promise((told) => tellers.push(() => told({ skipped: false })))),
    },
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
  const systems: Array<{ phase: string; id: string; run(c: { dt: number }): void }> = []
  const windows: Win[] = []
  let command!: { run(args: string[]): unknown }
  const save = { hasData: false }
  let saver!: { save(): unknown; load(d: never): void }
  const camera = {
    tilt: 4,
    tiltBy(degrees: number) {
      this.tilt += degrees
    },
  }
  const own: Record<string, unknown> = {
    render: { camera, views: { setModel: (e: Entity, model: Entity['model']) => void (e.model = model) } },
    id: 'projects',
    config: { define: (schema: { parse(v: unknown): unknown }) => schema.parse({}) },
    engineConfig: { placement: { edge: 0, clearance: 1, step: 1 } },
    createRegistry: (name: string) => registry(name),
    registry,
    findRegistry: registry,
    components: { define: () => {} },
    walk: {
      path: (start: Cell, { to, avoid }: { to: Cell; avoid?: (x: number, z: number) => boolean }) =>
        findPath(start, {
          target: to,
          isGoal: (c) => c.x === to.x && c.z === to.z,
          canStep: (_a, { x, z }) => dry(x, z) && !avoid?.(x, z) && !world.blockerAt(x, z),
        }),
    },
    placement: {
      sizeX: W,
      sizeZ: D,
      mark: () => {},
      clear: () => {},
      fits,
      relax: (f: (fit: typeof fits) => unknown) => f(fits),
      find: (n: { x: number; z: number }) => ({ ...n, y: STAND }),
    },
    entities: {
      query: (...keys: string[]) => fakeQuery(entities, keys),
      player: () => fakeQuery(entities, ['player', 'transform']).first,
      set: (e: Entity, k: string, v: unknown) => void Object.assign(e, { [k]: v }),
      spawn,
      despawn: (e: Entity) => entities.delete(e),
    },
    services: { provide: (n: string, v: unknown) => (services[n] = v), get: (n: string) => services[n], find: (n: string) => services[n] },
    save: { ...save, register: (s: never) => (saver = s), saveNow: () => Promise.resolve() },
    time: { hour: 12, dayIndex: 3, claim: (k: string) => !claims.has(k) && !!claims.add(k) },
    // (the real scenes take a hold while one plays; here a playing scene is just this signal)
    control: fakeControl(() => modal.value || !!scene.value),
    ui: new Proxy({ modalOpen: modal, window: (w: Win) => windows.push(w) }, { get: (o, k) => (k in o ? o[k as never] : nothing) }),
    systems: { add: (s: never) => systems.push(s) },
    interiors: inside,
    commands: { register: (c: never) => (command = c) },
    events,
    deeds,
    hooks,
    world,
  }
  projects.setup!(new Proxy(own, { get: (o, k) => (k in o ? o[k as string] : nothing) }) as unknown as PluginApi)
  for (const p of (JSON5.parse(projectData) as { entries: [] }).entries) registry('projects:projects').register(p, 'x')
  for (const s of (JSON5.parse(stageData) as { entries: [] }).entries) registry('projects:stages').register(s, 'x')

  const start = () => events.emit('session:started', {} as never)
  const props = (part?: string, project = TRAIL) => [...entities].filter((e) => e.projectProp?.project === project && (!part || e.projectProp.part === part))
  const read = () => {
    const ctx = { target: props('sign')[0], actor: me } as never
    ;(registry('interactions').get('projects:sign') as unknown as InteractionDef).run(ctx)
  }
  return {
    ...{
      far,
      registry,
      findRegistry: registry,
      services,
      camera,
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
      news,
      tellers,
      modal,
      inside,
      claims,
      start,
      props,
      read,
      spawn,
      at,
    },
    day: (dayIndex: number) => {
      ;(own.time as { dayIndex: number }).dayIndex = dayIndex
      events.emit('time:day', {} as never)
    },
    board: () => windows[0]!.component().props,
    full: () => void (room = 0),
    state: (project = TRAIL) => (saver.save() as { projects: Record<string, ProjectState> }).projects[project]!,
    command: (args: string[]) => command.run(args),
    /** The button in the window: the n-th kind of help of the stage. */
    give: (n: number) => windows[0]!.component().props.give(TRAIL, n),
    talk: (id: string) => deeds.did('talk', { id }),
    tick: () => systems.forEach((s) => inside.outdoors && s.phase === 'update' && s.run({ dt: 1 })),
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
    expect(i.state().route).toHaveLength(def().length)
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
    expect(i.state()).toMatchObject({ started: true, given: stage(0).accepts[2]!.worth, helpers: ['villagers:a'] })
  })
  it('takes only what the stage still needs', () => {
    i.read()
    put('core:stick', 4)
    put('core:stick', 30)
    i.give(0)
    // as many sticks as fill the stage, and no more
    const sticks = stage(0).accepts[0]!
    expect(left('core:stick')).toBe(34 - Math.ceil(stage(0).need / sticks.worth) * sticks.per)
    expect(i.state()).toMatchObject({ stage: 1, given: 0 })
  })
  it('takes whistles by the hundred, and a tag from whatever answers to it', () => {
    i.read()
    i.talk('villagers:a')
    i.talk('villagers:b')
    i.talk('villagers:c')
    // two portions and a half: the half stays in the wallet
    const bells = stage(1).accepts[2]!
    expect(bells.do).toBe('bells')
    i.bells.value = bells.per * 2.5
    i.give(2)
    expect(i.bells.value).toBe(bells.per / 2)
    expect(i.state()).toMatchObject({ stage: 1, given: bells.worth * 2 })
  })
  it('goes on from a save', () => {
    i.read()
    i.talk('villagers:a')
    const d = i.saved()
    const route = i.state().route
    i = island()
    i.load(d)
    i.start()
    expect(i.state()).toMatchObject({ started: true, given: stage(0).accepts[2]!.worth, helpers: ['villagers:a'], route })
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
  it('of several projects, all their stages at once, is one piece of news each: the newest stage, with a word of those before it', async () => {
    const ids = DEFS.map((d) => d.id)
    for (const id of ids) for (let n = 0; n < 4; n++) i.command(['fill', id])
    for (let n = 0; n < ids.length; n++) i.tick()
    for (const id of ids) expect(i.state(id)).toMatchObject({ stage: 4, shown: 4 })
    expect(i.bells.value).toBe(ALL_BELLS)
    // each stage is told again with the ones before it under the project's own key: the last of each is what is heard
    const heard = [...new Map(i.news.map((n) => [n.key, n])).values()]
    expect(heard.map((n) => [n.key, n.script])).toEqual([
      [TRAIL, 'projects:shore_open'],
      ['projects:greenhouse', 'projects:greenhouse_open'],
      ['projects:stars', 'projects:stars_open'],
      ['projects:pier', 'projects:pier_open'],
    ])
    for (const n of heard) {
      expect(n).toMatchObject({ topic: 'projects', teller: 'kapa', facts: { done: true, what: expect.any(String) } })
      expect((n.vars as { before: string }).before).not.toBe('')
    }
    // the camera is sent to what was built, and each is somewhere else
    const { site } = i.state('projects:greenhouse')
    const place = heard[1]!.facts!.place!
    expect(site!.cells.some((c) => c.x === Math.floor(place.x) && c.z === Math.floor(place.z))).toBe(true)
    expect(Math.abs(place.front!)).toBeLessThan(0.1) // (its door looks south)
    expect(new Set(heard.map((n) => `${n.facts!.place!.x},${n.facts!.place!.z}`)).size).toBe(ids.length)
  })
  it('of a greenhouse only pegged out is where it is going to stand, not at the path to it', () => {
    i.command(['fill', 'greenhouse'])
    i.tick()
    const { site } = i.state('projects:greenhouse')
    expect(site?.built).toBeFalsy()
    const place = i.news.at(-1)!.facts!.place!
    expect(site!.cells.some((c) => c.x === Math.floor(place.x) && c.z === Math.floor(place.z))).toBe(true)
  })
  it('a stage that comes up once the last was told speaks only of itself', async () => {
    fill()
    i.tick()
    i.tellers.at(-1)!()
    await Promise.resolve()
    await Promise.resolve()
    fill()
    i.tick()
    expect((i.news.at(-1)!.vars as { before: string }).before).toBe('')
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
    const stages = i.registry('projects:stages') as unknown as {
      all(): Array<{ project: string; order: number; build: string }>
      get(id: string): { build: string }
    }
    const kinds = ['deck', 'furnish', 'open', 'markers']
    stages
      .all()
      .filter((s) => s.project === TRAIL)
      .sort((a, b) => a.order - b.order)
      .forEach((s, n) => (s.build = kinds[n]!))
    const next = () => (fill(), i.tick())
    next()
    expect(i.deck().length).toBeGreaterThan(def().length)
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
    expect(i.state().given).toBe(2 * stage(3).accepts[1]!.worth)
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
    expect(i.bells.value).toBe(def().reward.bells)
    expect(left(def().reward.items[0]!.item)).toBe(1)
    expect(i.props('sign')).toHaveLength(2)
    i.start()
    i.out()
    i.tick()
    expect(i.bells.value).toBe(def().reward.bells)
    expect(i.props()).toHaveLength(furniture + 1)
    // (what stood untold is told of too; nobody listens here, so the last one is offered at each start)
    expect(i.played).toEqual(['projects:shore_furnish', 'projects:shore_open', 'projects:shore_open'])
  })
  it('is told of after a load, if the game was closed before that, and only once', async () => {
    fill()
    i.tick()
    expect(i.state()).toMatchObject({ shown: 1, told: 0 })
    const [scene] = i.played
    const d = i.saved()
    i = island()
    i.load(d)
    i.start()
    i.tick()
    expect(i.played).toEqual([scene])
    i.tellers[0]!()
    await Promise.resolve()
    await Promise.resolve()
    expect(i.state().told).toBe(1)
    i.start()
    i.tick()
    expect(i.played).toEqual([scene])
  })
  it('leaves the reward at the feet when the pockets are full', () => {
    for (let n = 0; n < 4; n++) {
      fill()
      if (n === 3) i.full()
      i.tick()
    }
    expect([...i.entities].some((e) => e.item?.id === def().reward.items[0]!.item)).toBe(true)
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

  it('rotates the evening walks through every finished site', () => {
    const projects = [TRAIL, 'projects:greenhouse', 'projects:stars', 'projects:pier']
    for (const id of projects)
      for (let n = 0; n < 4; n++) {
        i.command(['fill', id])
        i.tick()
      }
    const visited = new Set<string>()
    for (let d = 0; d < 4; d++) {
      i.day(d)
      for (const id of NEIGHBOURS)
        if (doing(id, 18) === 'own') {
          const at = spot(id)!
          const back = i.props('glasshouse', 'projects:greenhouse')[0]!.transform!
          if (at.x === back.x && at.z === back.z + 2) visited.add('projects:greenhouse')
          for (const project of projects) if (i.state(project).route.some((c) => c.x === Math.floor(at.x) && c.z === Math.floor(at.z))) visited.add(project)
        }
    }
    expect(visited).toEqual(new Set(projects))
  })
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
    expect(mark.places()).toHaveLength(DEFS.length)
    const before = note.line()!.text
    i.read()
    expect(note.line()!.text).not.toBe(before)
    for (let n = 0; n < 4; n++) {
      fill()
      i.tick()
    }
    expect(mark.places()).toHaveLength(DEFS.length - 1)
    expect(note.line()).not.toBeNull()
    for (const p of ['stars', 'pier', 'greenhouse'])
      for (let n = 0; n < 4; n++) {
        i.command(['fill', p])
        i.tick()
      }
    expect(mark.places()).toEqual([])
    expect(note.line()).toBeNull()
  })
  it('tells other plugins how far it is', () => {
    const progress = () => (i.services['projects:progress'] as { all(): { id: string }[] }).all().filter((p) => p.id === TRAIL)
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

describe('the four community projects', () => {
  it('uses one board for contributions and adds new sites to a trail-only save', () => {
    i.read()
    put('core:stick', 2)
    i.give(0)
    const trail = structuredClone(i.state())
    i = island()
    i.load({ projects: { [TRAIL]: trail } } as never)
    i.start()
    expect(i.state()).toEqual(trail)
    i.read()
    const board = i.board()
    expect(board.choices).toHaveLength(DEFS.length)
    const garden = board.choices.find((p) => p.id === 'projects:greenhouse')!
    board.select(garden)
    put('core:stick', 4)
    board.give(garden.id, 0)
    expect(i.state(garden.id)).toMatchObject({ started: true, given: 4 * stage(0, garden.id).accepts[0]!.worth })
    expect(i.state()).toEqual(trail)
    expect(left('core:stick')).toBe(0)
  })
  it('builds in reverse order with independent routes and keeps landmarks and rewards on reload', () => {
    const ids = ['projects:pier', 'projects:stars', 'projects:greenhouse', TRAIL]
    const cells = new Set<string>()
    for (const id of ids) {
      const route = i.state(id).route
      expect(route.length, id).toBeGreaterThan(0)
      for (const c of route) {
        expect(cells.has(key(c))).toBe(false)
        cells.add(key(c))
      }
      for (let n = 0; n < 4; n++) {
        i.command(['fill', id])
        i.load(i.saved())
        i.tick()
        expect(i.state(id).shown).toBe(n + 1)
      }
      expect(i.props('sign', id)[0]?.model).toMatchObject({ ref: 'projects:sign', palette: { 'projects:sign': def(id).picture } })
    }
    const progress = () => (i.services['projects:progress'] as { all(): { done: boolean }[] }).all()
    expect(progress().map((p) => p.done)).toEqual([true, true, true, true])
    expect(new Set(i.played).size).toBe(STAGES.length)
    expect(i.bells.value).toBe(ALL_BELLS)
    expect(i.given).toHaveLength(DEFS.length)
    i.load(i.saved())
    i.start()
    i.out()
    i.tick()
    expect(new Set(i.played).size).toBe(STAGES.length)
    expect(i.given).toHaveLength(DEFS.length)
    for (const id of ids.slice(0, 3)) expect(i.props('sign', id).map((e) => e.model?.ref)).toEqual(['projects:sign'])
  })
})

describe('the signs of the projects', () => {
  const on = (id: string) => i.props('sign', id)[0]!.model!.palette!
  const suns = (id: string) => [1, 2, 3, 4].map((n) => on(id)[`projects:step_${n}`]?.replace('projects:step_', '') ?? '')

  it('show each its own picture', () => {
    const pictures = DEFS.map((d) => on(d.id)['projects:sign'])
    expect(new Set(pictures).size).toBe(DEFS.length)
  })

  it('paint a sun for each stage done, half of one for a stage begun, and wear a rosette at the end', () => {
    expect(suns(TRAIL)).toEqual(['', '', '', ''])
    i.command(['fill', TRAIL])
    expect(suns(TRAIL)).toEqual(['full', '', '', ''])
    i.tick()
    i.bells.value = 100
    i.read()
    i.give(stage(1).accepts.findIndex((a) => a.do === 'bells'))
    expect(suns(TRAIL)).toEqual(['full', 'half', '', ''])
    expect(on(TRAIL)['projects:done']).toBe('')
    for (let n = 1; n < 4; n++) {
      // (all is given, the last of it is not built yet)
      expect(on(TRAIL)['projects:done']).toBe('')
      i.command(['fill', TRAIL])
      expect(on(TRAIL)['projects:done']).toBe('')
      i.tick()
    }
    expect(suns(TRAIL)).toEqual(['full', 'full', 'full', 'full'])
    expect(on(TRAIL)['projects:done']).toBeUndefined()
  })

  it('are drawn anew on an island saved when all of them were the same blank board', () => {
    const sign = i.props('sign', 'projects:stars')[0]!
    sign.model = { ...sign.model!, ref: 'decor:sign', palette: undefined }
    i.load(i.saved())
    i.start()
    expect(on('projects:stars')['projects:sign']).toBe('projects:sign_stars')
  })
})

describe('walk-in greenhouse', () => {
  const id = 'projects:greenhouse'
  it('upgrades the miniature once without covering the doorway or duplicating beds on reload', () => {
    const roofs: unknown[] = []
    i.services['snow:cover'] = { roof: (area: unknown) => void roofs.push(area) }
    const sign = i.props('sign', id)[0]!
    sign.model!.ref = id
    // an island saved with the greenhouse finished, as the miniature it then was
    const old = i.saved() as { projects: Record<string, ProjectState> }
    Object.assign(old.projects[id]!, { started: true, stage: 4, shown: 4, told: 4 })
    i.load(old as never)
    i.start()
    const back = i.props('glasshouse', id)[0]!
    expect(back.blocker).toMatchObject({ w: 7, d: 1 })
    const x = Math.floor(back.transform!.x),
      z = Math.floor(back.transform!.z)
    expect(i.props('sign', id)[0]!.model!.ref).toBe('projects:sign')
    const covered = new Set<string>()
    for (const e of [back, ...i.props('wall', id)]) {
      const { w, d } = e.blocker!
      for (let ix = 0; ix < w!; ix++) for (let iz = 0; iz < d!; iz++) covered.add(key({ x: e.transform!.x - w! / 2 + ix, z: e.transform!.z - d! / 2 + iz }))
    }
    expect(roofs.at(-1)).toEqual({ x: x - 3, z, w: 7, d: 5 })
    expect(covered.size).toBe(19)
    for (let dz = 1; dz <= 4; dz++) {
      const aisle = key({ x, z: z + dz })
      expect(i.grid.get(aisle)).toBe('projects:boardwalk')
      expect(covered.has(aisle)).toBe(false)
      if (dz < 4)
        for (const dx of [-2, -1, 1, 2]) {
          const bed = key({ x: x + dx, z: z + dz })
          expect(i.grid.get(bed)).toBe('projects:bed')
          expect(covered.has(bed)).toBe(false)
        }
    }
    i.load(i.saved())
    i.start()
    i.out()
    expect(i.props('glasshouse', id)).toHaveLength(1)
    expect(i.props('wall', id)).toHaveLength(4)
    expect(i.given).toHaveLength(0)
    expect(i.played).toHaveLength(0)
  })
})

describe('construction failures', () => {
  const garden = 'projects:greenhouse'
  it('does not take items when no reachable plot is available', () => {
    i.read()
    const board = i.board()
    board.select(board.choices.find((p) => p.id === garden)!)
    i.far.from = 0
    put('core:stick', 10)
    board.give(garden, 0)
    expect(i.state(garden)).toMatchObject({ blocked: true, stage: 0, given: 0 })
    expect(left('core:stick')).toBe(10)
    i.far.from = W
    board.give(garden, 0)
    expect(i.state(garden).stage).toBe(1)
    expect(left('core:stick')).toBe(0)
  })
  it('rolls back a refused bed, keeps paid work and retries once without duplicate rewards', () => {
    for (let n = 0; n < 2; n++) {
      i.command(['fill', garden])
      i.tick()
    }
    const grid = new Map(i.grid)
    const set = i.world.setBlock
    i.world.setBlock = (x, y, z, id) => id !== 'projects:bed' && set(x, y, z, id)
    i.command(['fill', garden])
    i.tick()
    expect(i.grid).toEqual(grid)
    expect(i.props('glasshouse', garden)).toHaveLength(0)
    expect(i.state(garden)).toMatchObject({ stage: 3, shown: 2, blocked: true })
    i.command(['fill', garden])
    i.tick()
    expect(i.given).toHaveLength(0)
    i.world.setBlock = set
    for (let n = 0; n < 8; n++) i.tick()
    expect(i.props('wall', garden)).toHaveLength(4)
    expect(i.given).toHaveLength(1)
    i.command(['reset', garden])
    expect([...i.grid.values()].includes('projects:bed')).toBe(false)
    expect(i.props('wall', garden)).toHaveLength(0)
  })
  it('repairs a missing wall without replaying the opening', () => {
    for (let n = 0; n < 4; n++) {
      i.command(['fill', garden])
      i.tick()
    }
    i.entities.delete(i.props('wall', garden)[0]!)
    i.load(i.saved())
    i.start()
    i.out()
    expect(i.props('wall', garden)).toHaveLength(4)
    expect(i.given).toHaveLength(1)
  })
  it('makes an actual two-lane berth and forwards boarding to the ferry service', () => {
    const id = 'projects:pier'
    let calls = 0
    i.services['expeditions:call'] = () => {
      calls++
    }
    for (let n = 0; n < 4; n++) {
      i.command(['fill', id])
      i.tick()
    }
    const cells = i.state(id).site!.cells
    expect(cells).toHaveLength(10)
    for (const c of cells) expect(i.world.getBlock(c.x, c.y, c.z)).toBe('projects:boardwalk')
    const call = i.registry('interactions').get('projects:dock') as unknown as InteractionDef
    const ctx = { ...cells[0], actor: i.me } as never
    expect(call.when!(ctx)).toBe(true)
    call.run(ctx)
    expect(calls).toBe(1)
    expect(i.props('landmark', id)).toHaveLength(1)
  })
})

it('observes the current sky only after opening and restores the previous tilt when walking away', () => {
  const id = 'projects:stars'
  let sky = 'day'
  i.services['sky:observation'] = () => sky
  for (let n = 0; n < 3; n++) {
    i.command(['fill', id])
    i.tick()
  }
  const observe = i.registry('interactions').get('projects:lookout') as unknown as InteractionDef
  const ctx = { ...i.state(id).site!.cells[1], actor: i.me } as never
  expect(observe.when!(ctx)).toBe(false)
  i.command(['fill', id])
  i.tick()
  expect(observe.when!(ctx)).toBe(true)
  for (sky of ['day', 'clouds']) {
    observe.run(ctx)
    expect(i.camera.tilt).toBe(4)
  }
  for (sky of ['clear', 'shower']) {
    observe.run(ctx)
    expect(i.camera.tilt).toBeGreaterThan(4)
    i.me.transform!.x += 2
    i.tick()
    expect(i.camera.tilt).toBe(4)
  }
})

it.each([7, 42, 4242, 67890])('provides disjoint reachable sites on the constrained beach for seed %i', (seed) => {
  i = island(seed)
  i.start()
  const used = new Set<string>()
  for (const p of ['stars', 'greenhouse', 'pier']) {
    for (let n = 0; n < 4; n++) {
      i.command(['fill', p])
      i.tick()
    }
    const site = i.state('projects:' + p).site!
    expect(site.built).toBe(true)
    for (const cell of site.cells) {
      expect(used.has(key(cell))).toBe(false)
      used.add(key(cell))
    }
    expect(i.world.blockerAt(site.entrance.x, site.entrance.z)).toBeUndefined()
  }
})

it('credits one conversation to the selected project when several are underway', () => {
  i.read()
  const board = i.board()
  const garden = board.choices.find((p) => p.id === 'projects:greenhouse')!
  board.select(garden)
  i.talk('neighbour')
  expect(i.state(garden.id).helpers).toEqual(['neighbour'])
  expect(i.state().helpers).toHaveLength(0)
})

describe('while the player is in a room', () => {
  const GARDEN = 'projects:greenhouse'
  const selected = () => {
    i.read()
    const board = i.board()
    board.select(board.choices.find((p) => p.id === GARDEN)!)
  }
  it('a talk in a neighbour’s home helps a project with a site as one outdoors does', () => {
    selected()
    i.in()
    i.talk('neighbour')
    expect(i.state(GARDEN)).toMatchObject({ helpers: ['neighbour'], given: stage(0, GARDEN).accepts.find((a) => a.do === 'talk')!.worth })
    expect(i.state(GARDEN).blocked).toBeUndefined()
  })
  it('a site found blocked outdoors stays so: the talk counts and tells nothing of the ground', () => {
    selected()
    i.state(GARDEN).blocked = true
    i.in()
    i.talk('neighbour')
    expect(i.state(GARDEN)).toMatchObject({ helpers: ['neighbour'], blocked: true })
  })
  it('the ground kept for a building is still kept: nothing comes up on it by itself', () => {
    selected()
    i.talk('neighbour')
    const { x, y, z } = i.state(GARDEN).site!.entrance
    const kept = () => i.hooks.run('place:blocked', false, { x, y, z })
    expect(kept()).toBe(true)
    i.in()
    expect(kept()).toBe(true)
  })
})

it('does not celebrate a trail deck when world edits are refused', () => {
  i.read()
  fill()
  i.tick()
  const write = i.world.setBlock
  i.world.setBlock = () => false
  fill()
  i.tick()
  expect(i.state()).toMatchObject({ stage: 2, shown: 1, blocked: true })
  i.world.setBlock = write
  for (let n = 0; n < 8; n++) i.tick()
  expect(i.state().shown).toBe(2)
  expect(i.deck().length).toBeGreaterThan(0)
})

describe('the planks of a trail and a shovel', () => {
  const lift = () => i.registry('interactions').get('projects:lift') as unknown as InteractionDef
  const cellOf = (k: string) => {
    const [x, y, z] = k.split(',').map(Number) as [number, number, number]
    return { x, y, z }
  }
  const at = (k: string) => ({ ...cellOf(k), actor: i.me, block: i.grid.get(k), entities: [] }) as never
  const built = () => {
    i.read()
    for (let n = 0; n < 4; n++) (fill(), i.tick())
    expect(i.state()).toMatchObject({ stage: 4, shown: 4 })
    i.given.length = 0
  }
  /** The island as saved, opened anew. */
  const reopened = (saved = i.saved()) => {
    const { grid, entities } = i
    i = island()
    i.load(saved)
    for (const [k, v] of grid) i.grid.set(k, v)
    for (const e of entities) if (e.projectProp) i.entities.add(e)
    i.start()
  }

  it('come up one cell at a time: the ground is back, the planks are in the pockets, the project stays done', () => {
    built()
    const [a, b] = i.deck() as [string, string]
    const many = i.deck().length
    expect(lift().when!(at(a))).toBe(true)
    expect(lift().run(at(a))).not.toBe(false)
    expect(i.grid.get(a)).toBe('core:sand')
    expect(i.grid.get(b)).toBe('projects:boardwalk')
    expect(i.given).toEqual(['landscaping:wood'])
    expect(lift().when!(at(a))).toBe(false)
    expect(i.deck()).toHaveLength(many - 1)
    expect(i.state()).toMatchObject({ stage: 4, shown: 4 })
  })

  it('stay up after a visit indoors, a save and a load', () => {
    built()
    const [a, b] = i.deck() as [string, string]
    lift().run(at(a))
    i.in()
    i.out()
    expect(i.grid.get(a)).toBe('core:sand')
    reopened()
    expect(i.grid.get(a)).toBe('core:sand')
    expect(i.grid.get(b)).toBe('projects:boardwalk')
  })

  it('may all be taken up, and the project is still done', () => {
    built()
    for (const k of i.deck()) lift().run(at(k))
    i.out()
    reopened()
    for (let n = 0; n < 8; n++) i.tick()
    expect(i.deck()).toEqual([])
    expect(i.state()).toMatchObject({ stage: 4, shown: 4 })
    expect(i.state().blocked).toBeUndefined()
  })

  it('stay where they are when the pockets are full', () => {
    built()
    const [a] = i.deck() as [string]
    i.full()
    expect(lift().run(at(a))).toBe(false)
    expect(i.grid.get(a)).toBe('projects:boardwalk')
  })

  it('come up on an island from before it was kept what lay under them', () => {
    built()
    const saved = i.saved() as { projects: Record<string, ProjectState> }
    delete saved.projects[TRAIL]!.deck
    reopened(saved as never)
    const [a] = i.deck() as [string]
    expect(lift().when!(at(a))).toBe(true)
    lift().run(at(a))
    expect(i.grid.get(a)).toBe('core:sand')
  })

  it("are left alone where a trail led over what is now its own building's floor", () => {
    const id = 'projects:greenhouse'
    const saved = i.saved() as { projects: Record<string, ProjectState> }
    Object.assign(saved.projects[id]!, { started: true, stage: 4, shown: 4 })
    i.load(saved as never)
    i.start()
    const door = i.props('glasshouse', id)[0]!.transform!
    const aisle = { x: Math.floor(door.x), z: Math.floor(door.z) + 2 }
    const k = `${aisle.x},${STAND - 1},${aisle.z}`
    expect(i.grid.get(k)).toBe('projects:boardwalk')
    const again = i.saved() as { projects: Record<string, ProjectState> }
    again.projects[id]!.route = [aisle]
    delete again.projects[id]!.deck
    i.load(again as never)
    i.start()
    expect(lift().when!(at(k))).toBe(false)
  })

  it('are left alone where they are the floor of a building', () => {
    const k = `3,${STAND - 1},3`
    i.grid.set(k, 'projects:boardwalk')
    expect(lift().when!(at(k))).toBe(false)
  })
})
