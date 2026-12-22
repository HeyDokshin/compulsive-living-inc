import type { PluginSystemDef } from '../../loop/Scheduler'
import type { IslandRandom } from '../../util/RandomStreams'
import type { Deed, DeedReport } from '../../deeds/Deeds'
import type { CommandDef, Components, Entity, GameEvents, GameHooks, Services } from '../../types'
import type { Dispose } from '../../util/disposables'
import type { PlainObject } from '../../util/objects'
import type { ZodType } from 'zod'
import type { ApiContext } from './context'
import { QueryView, type EntityQuery } from './entityQuery'

/** The plugin's own parts of the simulation: events, hooks, systems, components, entities, config, commands, services. */
/** The player's entity: who plays, and where they stand. */
export type PlayerEntity = Entity & Required<Pick<Components, 'player' | 'transform'>>

export interface CoreApi {
  events: {
    on<K extends keyof GameEvents>(name: K, fn: (payload: GameEvents[K]) => void): Dispose
    once<K extends keyof GameEvents>(name: K, fn: (payload: GameEvents[K]) => void): Dispose
    /** Tell everyone listening. A plugin emits its own events only (`owner:…`). */
    emit<K extends keyof GameEvents>(name: K, payload: GameEvents[K]): void
  }

  hooks: {
    tap<K extends keyof GameHooks>(
      name: K,
      fn: (value: GameHooks[K]['value'], ctx: GameHooks[K]['ctx']) => GameHooks[K]['value'],
      opts?: { priority?: number },
    ): Dispose
    run<K extends keyof GameHooks>(name: K, value: GameHooks[K]['value'], ctx: GameHooks[K]['ctx']): GameHooks[K]['value']
  }

  systems: {
    /**
     * `id` is prefixed with the plugin namespace if it has none, and so are the ids in `after` and `before`.
     * Order among systems of one phase is said by name: `after: ['characters:biped']`.
     */
    add(def: PluginSystemDef): Dispose
  }

  components: {
    /**
     * Declare a component: its schema validates spawns and drives saves/inspector. A component is saved with its
     * entity unless `persistent: false`. When its saved shape changes, raise `version` and add the step from the
     * version before to `migrations` (`{ 1: (old) => new }`): entities of older saves go through every step in turn.
     * A mod names its components `modid:name`. `was` lists the names it had before: saved entities that have it
     * under one of them get it under the new one.
     */
    define(
      name: keyof Components & string,
      schema?: ZodType,
      opts?: { persistent?: boolean; version?: number; migrations?: Record<number, (data: unknown) => unknown>; was?: readonly string[] },
    ): void
  }

  entities: {
    /** Entities that have all these components, kept up to date by the engine. Asking again gives the same view. */
    query<K extends keyof Components>(...components: K[]): EntityQuery<Entity & Required<Pick<Components, K>>>
    /** Who plays: the player's entity, where it stands. None before an island is entered. Costs nothing to ask each frame. */
    player(): PlayerEntity | undefined
    spawn(source: string | Components, overrides?: Components): Entity
    despawn(entity: Entity): void
    /** Is the entity still there (spawned and not despawned)? */
    has(entity: Entity): boolean
    /**
     * Give an entity a component, checked against its schema, in place of the one it may have: queries see the
     * entity leave and come back, so what follows a component (a building's footprint) follows the change.
     */
    set<K extends keyof Components>(entity: Entity, component: K, value: NonNullable<Components[K]>): void
    /** Take a component away from an entity. */
    unset(entity: Entity, component: keyof Components): void
  }

  config: {
    /** Define this plugin's config (`config/<id>.json5`). Returns live values, tunable in the debug panel. */
    define<T extends PlainObject>(schema: ZodType<T>): T
    onChange(fn: () => void): Dispose
  }

  commands: {
    register(cmd: Omit<CommandDef, 'id'> & { id?: string }): void
  }

  /**
   * What somebody did. The plugin that owns an action tells it (`api.deeds.did('catch', { actor, id, of: 'items' })`);
   * whoever counts progress listens here, to every plugin at once, a mod's too. The game's own kinds are short
   * (`catch`, `pick`, `craft`, `cook`, `sell`, `buy`, `talk`, `gift`, `help`, `donate`, `harvest`, and the engine's
   * `interact`, `open`, `visit`); a mod's are its own by name (`mymod:dance`).
   */
  deeds: {
    did(kind: string, what?: DeedReport): void
    on(fn: (deed: Deed) => void): Dispose
    /** Was it the player's doing? */
    byPlayer(deed: Deed): boolean
    /** Is the deed what a task's `params` ask for (`tag`, `ids`, `place`, or a fact by name)? */
    fits(deed: Deed, params: Readonly<Record<string, unknown>> | undefined): boolean
  }

  /**
   * What happens by chance on the island (who moves in, what grows, what drops): `api.random()` is a number in
   * [0, 1), with `pick`, `chance`, `range` and `int`. The plugin's own row, begun from the island's seed and saved
   * with it, so the same island goes the same way. For what only decorates a frame use `Math.random`.
   */
  random: IslandRandom

  /** APIs that plugins offer each other. */
  services: {
    /** Offer one, named `owner:…`. */
    provide<K extends keyof Services & string>(name: K, impl: Services[K]): void
    /** A service whose provider is in `dependsOn`: it is there, or this throws. */
    get<K extends keyof Services & string>(name: K): Services[K]
    /** A service whose provider may be missing (`optionalDependsOn`): undefined when it is. */
    find<K extends keyof Services & string>(name: K): Services[K] | undefined
  }
}

export function createCoreApi(ctx: ApiContext): CoreApi {
  const { game, owner, track, ns, mine } = ctx
  let players: { first: PlayerEntity | undefined } | undefined
  // (one view of an engine query for the plugin, however often it asks)
  const views = new Map<object, unknown>()
  return {
    events: {
      on: (n, fn) => track(game.events.on(n, fn)),
      once: (n, fn) => track(game.events.once(n, fn)),
      emit: (n, p) => game.events.emit(mine('Event', n) as typeof n, p),
    },
    random: game.random.stream(owner),
    deeds: {
      // (the game's own kinds keep their short names; a mod's are its own by name, so two mods never meet in one)
      did: (kind, what) => game.deeds.did(ctx.builtIn ? kind : mine('Deed', kind), what),
      on: (fn) => track(game.deeds.on(fn)),
      byPlayer: (deed) => game.deeds.byPlayer(deed),
      fits: (deed, params) => game.deeds.fits(deed, params),
    },
    hooks: {
      tap: (n, fn, o) => track(game.hooks.tap(n, fn, o)),
      run: (n, v, c) => game.hooks.run(n, v, c),
    },
    systems: {
      add: (s) => track(game.scheduler.add({ ...s, id: ns(s.id), after: s.after?.map(ns), before: s.before?.map(ns) }, owner)),
    },
    components: {
      // (the game's own components keep their short names; a mod's are its own by name, so two mods never meet in one)
      define: (name, schema, o) => void track(game.entities.define(ctx.builtIn ? name : mine('Component', name), owner, schema, o)),
    },
    entities: {
      query: (...components) => {
        const query = game.entities.world.with(...components)
        let view = views.get(query)
        if (!view) views.set(query, (view = new QueryView(query, track)))
        return view as never // (the same entities: miniplex's `With` and the API's type say one thing)
      },
      player: () => (players ??= game.entities.world.with('player', 'transform')).first,
      spawn: (src, over) => game.entities.spawn(src, over),
      despawn: (e) => game.entities.despawn(e),
      has: (e) => game.entities.world.has(e),
      set: (e, component, value) => game.entities.set(e, component, value),
      unset: (e, component) => game.entities.unset(e, component),
    },
    config: {
      define: (schema) => game.config.define(owner, schema, owner),
      onChange: (fn) => track(game.config.onChange(owner, fn)),
    },
    commands: {
      register: (cmd) => game.commands.register({ ...cmd, id: cmd.id ?? `${owner}:${cmd.name}` }, owner),
    },
    services: {
      provide: (name, impl) => void track(game.services.provide(mine('Service', name) as typeof name, impl, owner)),
      get: (name) => (ctx.took(name), game.services.get(name)),
      find: (name) => (ctx.took(name), game.services.has(name) ? game.services.get(name) : undefined),
    },
  }
}
