/**
 * A plugin API to test a real plugin with: real registries, hooks, events and schemas over flat ground, and
 * the least of the rest that will do. What a plugin asks for that isn't here answers with nothing (and more of it),
 * and `unfaked()` tells which parts those were.
 */
import { Holds, type Hold, type HoldOptions } from '../../src/engine/control/Holds'
import { Deeds } from '../../src/engine/deeds/Deeds'
import { EventBus } from '../../src/engine/events/EventBus'
import { Hooks } from '../../src/engine/events/Hooks'
import type { InteractionContext, InteractionDef } from '../../src/engine/interact/Interactions'
import { Registry } from '../../src/engine/registry/Registry'
import { islandRandom, RandomStreams } from '../../src/engine/util/RandomStreams'
import type { Entity, GameEvents, GameHooks } from '../../src/engine/types'
import type { PluginApi } from '../../src/sdk'

/** Answers anything with more of itself. */
export const nothing: never = new Proxy(function () {}, {
  get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : k === Symbol.iterator ? () => [][Symbol.iterator]() : k === 'then' ? undefined : nothing),
  apply: () => nothing,
}) as never

/** The ground is this high everywhere. */
export const STAND = 5

/** The day a fake game begins on (`g.day(TODAY + 1)`: the next morning). */
export const TODAY = 100

type Plugin = { id: string; setup?(api: PluginApi): void }

/**
 * The names of the real API, to any depth, each of them optional and writable. What the fake offers (and what
 * a test puts into `api`) is checked against it: a part renamed or removed in the real API stops compiling here,
 * instead of quietly answering with `nothing`. What a function takes and gives back is left to the test.
 */
export type FakeOf<T> = T extends (...args: never[]) => unknown
  ? (...args: never[]) => unknown
  : T extends object
    ? { -readonly [K in keyof T]?: FakeOf<T[K]> }
    : unknown
export type FakeApi = FakeOf<PluginApi>

export function fakeGame() {
  const hooks = new Hooks<GameHooks>()
  const events = new EventBus<GameEvents>()
  const registries: Record<string, Registry<{ id: string }>> = {}
  const registry = (name: string) => (registries[name] ??= new Registry<{ id: string }>(name))
  /**
   * A plugin's own registry checks what is registered with the plugin's schema, as in the game — what a test put
   * there before the plugin was loaded as well (as the engine checks what came ahead of a registry's owner), and
   * here an entry that does not pass is an error, not one quietly left out.
   */
  const createRegistry = (name: string, schema?: never) => {
    const early = registries[name]
    if (!early) return (registries[name] = new Registry<{ id: string }>(name, schema))
    const had = early.ids().length
    early.reschema(schema)
    if (early.ids().length !== had) throw new Error(`[${name}] an entry registered before its plugin was loaded does not pass the plugin's schema`)
    return early
  }
  const services: Record<string, unknown> = {}
  const entities = new Set<Entity>()
  const claims = new Set<string>()
  const toasts: string[] = []
  /** The parts of the API a plugin asked for that this fake has not got (and answered with `nothing`), as `ui.window`. */
  const unfaked = new Set<string>()
  const lacking = <T extends object>(o: T, path: string): T =>
    new Proxy(o, {
      get: (t, k) => {
        if (k in t) return t[k as never]
        if (typeof k === 'string') unfaked.add(path + k)
        return nothing
      },
    })
  const seeded = new RandomStreams().stream('test')
  // (as in the game: the engine tells of an action done, a window opened, a place entered)
  const deeds = new Deeds({ has: (name) => name in registries, get: (name) => registries[name]! })
  events.on('interaction:performed', ({ id, ctx }) => deeds.did('interact', { actor: ctx.actor, id, of: 'interactions' }))
  events.on('ui:opened', ({ id }) => deeds.did('open', { id, facts: { window: id } }))
  events.on('interior:changed', ({ id }) => id && deeds.did('visit', { id }))
  let rolled: number | null = null
  const time = {
    dayIndex: TODAY,
    hour: 12,
    get sunHour(): number {
      return this.hour
    },
    season: 'summer',
    seasonOn(_dayIndex: number): string {
      return this.season
    },
    claimed: (k: string) => claims.has(k),
    claim: (k: string) => !claims.has(k) && !!claims.add(k),
  }
  /** Who listens to a query's entities coming and going (`onAdded`, `onRemoved`), by what the query asks of them. */
  const watches: Watch[] = []
  const tell = (e: Entity, kind: 'added' | 'removed', of: (w: Watch) => boolean = () => true) => {
    for (const w of watches) if (of(w) && w.keys.every((k) => k in e)) for (const fn of [...w[kind]]) fn(e)
  }
  const spawn = (a: unknown, b?: unknown) => {
    // a prefab's name, or the parts themselves
    const e = { ...((typeof a === 'string' ? b : a) as object) } as Entity
    entities.add(e)
    tell(e, 'added')
    return e
  }
  const query = (...keys: string[]) => {
    const watch: Watch = { keys, added: new Set(), removed: new Set() }
    watches.push(watch)
    return fakeQuery(entities, keys, watch)
  }
  const ui = {
    modalOpen: { value: false },
    toast: (text: string) => void toasts.push(text),
    itemIcon: () => Promise.resolve(''),
    portrait: () => Promise.resolve(''),
  } satisfies FakeApi['ui']
  const own = {
    config: { define: (schema: { parse(v: unknown): unknown }) => schema.parse({}) },
    createRegistry,
    registry,
    findRegistry: registry,
    control: fakeControl(() => ui.modalOpen.value),
    random: islandRandom(() => rolled ?? seeded()),
    deeds,
    entities: {
      query,
      player: () => fakeQuery(entities, ['player', 'transform']).first,
      spawn,
      // (those who listen hear of what goes while it still has its parts, and of a part set once it is there)
      despawn: (e: Entity) => {
        if (entities.has(e)) tell(e, 'removed')
        return entities.delete(e)
      },
      has: (e: Entity) => entities.has(e),
      set: (e: Entity, k: string, v: unknown) => {
        const came = entities.has(e) && !(k in e)
        Object.assign(e, { [k]: v })
        if (came) tell(e, 'added', (w) => w.keys.includes(k))
      },
      unset: (e: Entity, k: string) => {
        if (entities.has(e) && k in e) tell(e, 'removed', (w) => w.keys.includes(k))
        delete (e as Record<string, unknown>)[k]
      },
    },
    services: {
      provide: (name: string, impl: unknown) => void (services[name] = impl),
      get: (name: string) => services[name],
      find: (name: string) => services[name],
    },
    world: {
      sizeX: 64,
      sizeZ: 64,
      seed: 7,
      AIR: 'air',
      surfaceY: () => STAND,
      getBlock: (_x: number, y: number) => (y < STAND ? 'core:grass' : 'air'),
      isSolid: () => false,
      blockerAt: () => undefined,
      pickThrough: () => () => {},
    },
    interiors: { current: null, roomAt: () => null },
    time,
    events,
    hooks,
    ui: lacking(ui, 'ui.'),
  } satisfies FakeApi

  return {
    /** What somebody did, as plugins tell it (`g.deeds.did('catch', { actor, id, of: 'items' })`). */
    deeds,
    /** What `api.random` says from now on: this number every time (null: a steady row of them again). */
    roll: (value: number | null) => void (rolled = value),
    /** What plugins are given: set or replace parts of it before `load` (a room to be in, a world's size, `testing`). */
    api: own as FakeApi,
    hooks,
    events,
    registry,
    findRegistry: registry,
    services,
    entities,
    time,
    toasts,
    spawn,
    load: (plugin: Plugin) => plugin.setup!(lacking({ ...own, id: plugin.id }, '') as unknown as PluginApi),
    /**
     * What the plugins loaded so far asked of the API that is not faked: there they ran on `nothing`, so a test
     * that is about such a part has to put it into `api` first (`expect(g.unfaked()).not.toContain('placement')`).
     */
    unfaked: () => [...unfaked].sort(),
    items: (...defs: Array<{ id: string; name?: string; price?: number; stack?: number; tags?: string[] }>) =>
      defs.forEach((d) => registry('items').register({ name: d.id, stack: 10, tags: [], ...d } as never, 'test')),
    /** Someone with pockets of so many slots. */
    player: (slots: number) =>
      spawn({
        player: {},
        inventory: { slots: Array.from({ length: slots }, () => null), equipped: null },
        transform: { x: 10.5, y: STAND, z: 10.5, rotY: 0 },
      }),
    /** What lies on the ground. */
    drops: () => [...entities].filter((e) => e.item).map((e) => ({ id: e.item!.id, count: e.item!.count })),
    act: (id: string, ctx: Partial<InteractionContext>) => (registry('interactions').get(id) as unknown as InteractionDef).run(ctx as InteractionContext),
    /** The calendar moves to a day: the same event whichever way it went. */
    day: (dayIndex: number) => {
      const back = dayIndex < time.dayIndex
      time.dayIndex = dayIndex
      events.emit('time:day', { dayIndex, catchUp: false, back } as never)
    },
  }
}

/** `api.control` over the engine's own holds (no owner check): `holds` is the engine side, for a test to look at. */
export function fakeControl(modal: () => boolean = () => false) {
  const holds = new Holds(modal)
  return {
    holds,
    hold: (reason: string, opts?: HoldOptions) => holds.hold(reason, 'test', opts),
    wait: (fn: () => boolean) => holds.wait(fn),
    onHeld: (fn: (hold: Hold) => void) => holds.onHeld(fn),
    get free() {
      return holds.free
    },
    get locked() {
      return holds.locked.value
    },
    get frozen() {
      return holds.frozen.value
    },
  }
}

/** Those told of a query's entities: what the query asks of an entity, and who hears of one coming or going. */
export type Watch = { keys: readonly string[]; added: Set<(e: Entity) => void>; removed: Set<(e: Entity) => void> }

/**
 * What `api.entities.query` gives, over a test's own set of entities: it follows what comes and goes, as the engine's do.
 * `onAdded` and `onRemoved` are heard only with a `watch` (a game's own queries have one: told by `api.entities`
 * `spawn`, `despawn`, `set` and `unset`, not of an entity put into the set by hand).
 */
export function fakeQuery(entities: Iterable<Entity>, keys: readonly string[], watch?: Watch) {
  const listen = (to?: Set<(e: Entity) => void>) => (fn: (e: Entity) => void) => {
    to?.add(fn)
    return () => void to?.delete(fn)
  }
  const all = () => [...entities].filter((e) => keys.every((k) => k in e))
  return {
    [Symbol.iterator]: () => all()[Symbol.iterator](),
    get size() {
      return all().length
    },
    get first() {
      return all()[0]
    },
    onAdded: listen(watch?.added),
    onRemoved: listen(watch?.removed),
  }
}
