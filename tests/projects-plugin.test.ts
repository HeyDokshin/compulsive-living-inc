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
  for (const id of ['core:stick', 'core:shell', 'core:wood', 'core:stone', 'nature:iron', 'garden:tulip', 'decor:stone_lantern_default'])
    registry('items').register({ id, name: id, tags: id.startsWith('garden') ? ['garden:flowers'] : [] } as never, 'x')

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
  const fits = (x: number, z: number) => (dry(x, z) && !at(x, z) ? STAND : null)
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
  const save = { hasData: false }
  let saver!: { save(): unknown; load(d: never): void }
  const own: Record<string, unknown> = {
    id: 'projects',
    config: { define: (schema: { parse(v: unknown): unknown }) => schema.parse({}) },
    engineConfig: { placement: { edge: 0 } },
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
        with: (...keys: string[]) => [...entities].filter((e) => keys.every((k) => k in e)),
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
    ...{ events, hooks, world, grid, entities, me, pockets, bells, given, scene, played, modal, inside, claims, start, props, read, spawn, at },
    full: () => void (room = 0),
    state: () => (saver.save() as { projects: Record<string, ProjectState> }).projects[TRAIL]!,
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
