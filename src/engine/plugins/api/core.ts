import type { SystemDef } from '../../loop/Scheduler'
import type { CommandDef, Components, Entity, GameEvents, GameHooks, Services } from '../../types'
import type { Dispose } from '../../util/disposables'
import type { PlainObject } from '../../util/objects'
import type { World } from 'miniplex'
import type { ZodType } from 'zod'
import type { ApiContext } from './context'

/** The plugin's own parts of the simulation: events, hooks, systems, components, entities, config, commands, services. */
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
    /** `id` is prefixed with the plugin namespace if it has none. */
    add(def: SystemDef): Dispose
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
    readonly world: World<Entity>
    spawn(source: string | Components, overrides?: Components): Entity
    despawn(entity: Entity): void
  }

  config: {
    /** Define this plugin's config (`config/<id>.json5`). Returns live values, tunable in the debug panel. */
    define<T extends PlainObject>(schema: ZodType<T>): T
    onChange(fn: () => void): Dispose
  }

  commands: {
    register(cmd: Omit<CommandDef, 'id'> & { id?: string }): void
  }

  /** APIs that plugins offer each other. Add the provider to `dependsOn`. */
  services: {
    provide<K extends keyof Services & string>(name: K, impl: Services[K]): void
    get<K extends keyof Services & string>(name: K): Services[K]
    has(name: string): boolean
  }
}

export function createCoreApi(ctx: ApiContext): CoreApi {
  const { game, owner, track, ns, mine } = ctx
  return {
    events: {
      on: (n, fn) => track(game.events.on(n, fn)),
      once: (n, fn) => track(game.events.once(n, fn)),
      emit: (n, p) => game.events.emit(mine('Event', n) as typeof n, p),
    },
    hooks: {
      tap: (n, fn, o) => track(game.hooks.tap(n, fn, o)),
      run: (n, v, c) => game.hooks.run(n, v, c),
    },
    systems: {
      add: (s) => track(game.scheduler.add({ ...s, id: ns(s.id) }, owner)),
    },
    components: {
      // (the game's own components keep their short names; a mod's are its own by name, so two mods never meet in one)
      define: (name, schema, o) => void track(game.entities.define(ctx.builtIn ? name : mine('Component', name), owner, schema, o)),
    },
    entities: {
      world: game.entities.world,
      spawn: (src, over) => game.entities.spawn(src, over),
      despawn: (e) => game.entities.despawn(e),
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
      get: (name) => game.services.get(name),
      has: (name) => game.services.has(name),
    },
  }
}
