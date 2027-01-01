import { World } from 'miniplex'
import type { ZodType } from 'zod'
import {
  BlobShadowSchema,
  BlockerSchema,
  MODEL_MIGRATIONS,
  ModelSchema,
  SilhouetteSchema,
  TransformSchema,
  type Components,
  type Entity,
  type GameEvents,
  type GameHooks,
  type PrefabDef,
} from '../types'
import type { Registry } from '../registry/Registry'
import type { EventBus } from '../events/EventBus'
import type { Hooks } from '../events/Hooks'
import { deepMerge } from '../util/objects'
import { createLogger } from '../util/log'
import { dropped } from './dropped'
import { onOldRig } from '../save/skinnedBody'
import type { Dispose } from '../util/disposables'

import { tellOldPerson } from '../models/oldPerson'
import { checkMigrations, type Migrations } from '../save/versions'

export interface ComponentDef {
  name: string
  owner: string
  schema?: ZodType
  /** false = runtime only (three.js objects, caches): skipped by saves and the inspector. */
  persistent: boolean
  /** The version its saved shape is in, and the steps from each older one (see `save/versions.ts`). */
  version: number
  migrations?: Migrations
  /** Names it had before: a saved entity that has it under one of them gets it under this one. */
  was?: readonly string[]
}

const log = createLogger('entities')

/** Components every entity may have, known to the engine. */
const ENGINE_COMPONENTS: Array<Omit<ComponentDef, 'owner' | 'version'> & { version?: number }> = [
  { name: 'uid', persistent: true },
  { name: 'prefab', persistent: true },
  { name: 'name', persistent: true },
  { name: 'transform', schema: TransformSchema, persistent: true },
  { name: 'model', schema: ModelSchema, persistent: true, version: 7, migrations: MODEL_MIGRATIONS },
  { name: 'view', persistent: false },
  { name: 'placed', persistent: false },
  { name: 'silhouette', schema: SilhouetteSchema, persistent: true },
  { name: 'blobShadow', schema: BlobShadowSchema, persistent: true },
  { name: 'blocker', schema: BlockerSchema, persistent: true },
]

/** ECS world (miniplex) + component schemas + prefab spawning. */
export class Entities {
  readonly world = new World<Entity>()
  private components = new Map<string, ComponentDef>()
  /** Definitions undone while entities still have the components (a plugin whose start threw): how those are to be saved. */
  private undone = new Map<string, ComponentDef>()
  /**
   * Components given to entities under the definition there is now. One undone before that (a setup that threw) says
   * nothing of what the entities have: they came by an older one, or straight from a save.
   */
  private given = new Set<string>()
  private nextUid = 1
  /** What was said to be left out of a model: once of each field. */
  private readonly told = new Set<string>()

  constructor(
    private prefabs: Registry<PrefabDef>,
    private events: EventBus<GameEvents>,
    private hooks: Hooks<GameHooks>,
  ) {
    for (const c of ENGINE_COMPONENTS) this.components.set(c.name, { ...c, owner: 'engine', version: c.version ?? 1 })
  }

  define(
    name: string,
    owner: string,
    schema?: ZodType,
    opts: { persistent?: boolean; version?: number; migrations?: Migrations; was?: readonly string[] } = {},
  ): Dispose {
    const version = opts.version ?? 1
    checkMigrations(`Component "${name}"`, version, opts.migrations)
    const existing = this.components.get(name)
    if (existing && existing.owner !== owner) {
      throw new Error(`Component "${name}" is already defined by "${existing.owner}"`)
    }
    this.components.set(name, { name, owner, schema, persistent: opts.persistent ?? true, version, migrations: opts.migrations, was: opts.was })
    return () => {
      const def = this.components.get(name)
      if (def?.owner !== owner) return
      this.components.delete(name)
      if (this.given.delete(name)) this.undone.set(name, def)
    }
  }

  componentDefs(): ComponentDef[] {
    return [...this.components.values()]
  }

  /** What saves go by: the components defined now, and those whose definition is gone though entities still have them. */
  savedDefs(): ComponentDef[] {
    return [...new Map([...this.undone, ...this.components]).values()]
  }

  /** Resolve a prefab with its `extends` chain into a components object. */
  prefabComponents(id: string, seen = new Set<string>()): Components {
    if (seen.has(id)) throw new Error(`Prefab cycle: ${[...seen, id].join(' -> ')}`)
    seen.add(id)
    const def = this.prefabs.require(id)
    const parent = def.extends ? this.prefabComponents(def.extends, seen) : {}
    return deepMerge(parent, structuredClone(def.components)) as Components
  }

  /** Spawn from a prefab id (`player:player`) or from raw components. `saved`: they are of a save, and what is spoilt in it is nobody's mistake. */
  spawn(source: string | Components, overrides: Components = {}, { saved = false } = {}): Entity {
    const prefab = typeof source === 'string' ? source : undefined
    let comps: Components = typeof source === 'string' ? this.prefabComponents(source) : structuredClone(source)
    comps = deepMerge(comps, overrides)
    if (prefab) comps.prefab = prefab
    comps = this.hooks.run('entity:beforeSpawn', comps, { prefab })
    const given = comps.model
    comps = this.validate(comps)
    if (!saved) this.tellDropped(given, comps.model)
    comps.uid ??= this.nextUid++
    if (comps.uid >= this.nextUid) this.nextUid = comps.uid + 1 // restored from a save
    const entity = this.world.add(comps)
    this.events.emit('entity:spawned', { entity })
    return entity
  }

  despawn(entity: Entity): void {
    if (!this.world.has(entity)) return
    this.world.remove(entity)
    this.events.emit('entity:despawned', { entity })
  }

  /** Give an entity a component (checked like a spawn's), in place of the one it may have: queries re-index it. */
  set<K extends keyof Components>(entity: Entity, name: K, value: NonNullable<Components[K]>): void {
    const checked = this.check(name, value) as Entity[K]
    if (entity[name] !== undefined) this.world.removeComponent(entity, name)
    this.world.addComponent(entity, name, checked)
  }

  unset(entity: Entity, name: keyof Components): void {
    this.world.removeComponent(entity, name)
  }

  clear(): void {
    for (const e of [...this.world.entities]) this.despawn(e)
    this.undone.clear()
    this.given.clear()
  }

  /** Whoever wrote a model with a value it cannot have is told which. */
  private tellDropped(given: unknown, kept: unknown): void {
    // (a person of voxels is told of whole)
    if (!given || onOldRig(given)) return
    for (const field of dropped(given, kept)) {
      if (this.told.has(field)) continue
      this.told.add(field)
      log.warn(`a spawned model has "${field}" as no model can have it: left out`)
    }
  }

  private validate(comps: Components): Components {
    const out: Record<string, unknown> = { ...comps }
    for (const [key, value] of Object.entries(out)) out[key] = this.check(key, value)
    return out as Components
  }

  /** A component's value as its schema gives it (defaults filled in); throws when it does not fit. */
  private check(key: string, value: unknown): unknown {
    const def = this.components.get(key)
    if (!def) {
      console.warn(`[entities] component "${key}" is not defined (api.components.define) — kept as-is`)
      return value
    }
    this.given.add(key)
    if (!def.schema) return value
    if (key === 'model') tellOldPerson(value)
    const r = def.schema.safeParse(value)
    if (!r.success) {
      const issues = r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')
      throw new Error(`Component "${key}" is invalid: ${issues}`)
    }
    return r.data
  }
}
