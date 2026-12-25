import type { Dispose } from '../util/disposables'
import type { Entities } from '../ecs/Entities'
import type { VoxelWorld } from '../world/VoxelWorld'
import { createLogger } from '../util/log'
import { componentVersions, encodeWorld, serializeEntities } from './codec'
import { SAVE_FORMAT, type SaveData, type SavedEntity, type SaveMeta, type SavedPlugin } from './format'
import { migrateSave } from './migrations'
import { checkMigrations, migrateData, type Migrations } from './versions'

/** Anything with zod's `parse`: checks loaded data and gives it back in the shape the plugin expects. */
interface Parses<T> {
  parse(data: unknown): T
}

const log = createLogger('save')

/** How a plugin puts its own state into saves. */
export interface SaverDef<T = unknown> {
  /** Goes up when the shape of what `save()` returns changes; `migrations` then gets the step from the version before. */
  version: number
  save(): T
  load(data: T): void
  /** A step per older version: `migrations[n]` turns data of version n into version n + 1. Old data goes through all of them in turn. */
  migrations?: Migrations
  /** Checks what is loaded (after migrating) before `load` sees it; data that fails is kept aside untouched. */
  schema?: Parses<T>
}

/** What did not load from a save: it stays in the file as it was. */
export interface LoadFailure {
  key: string
  owner: string
  reason: string
}

/** Collects and distributes everything a save holds. Pure orchestration — storage lives elsewhere. */
export class SaveService {
  private savers = new Map<string, SaverDef & { owner: string }>()
  /** Saver keys that received data from the last loaded save. */
  readonly loadedKeys = new Set<string>()
  /** Data of plugins that are not loaded now — written back unchanged so it isn't lost. */
  private orphans: Record<string, SavedPlugin> = {}
  /** Entities that could not be spawned — written back too. */
  private lostEntities: SavedEntity[] = []
  /** What each saver last gave or got, in case it throws while saving. */
  private lastGood: Record<string, SavedPlugin> = {}
  /**
   * Data a saver could not read (a migration threw, it is newer than the plugin, it does not fit the schema): written
   * back as it was until it can be, instead of what the plugin made up in its place.
   */
  private unread: Record<string, SavedPlugin> = {}
  /** Versions of components the loaded save has that nobody defines now (a mod that is off). */
  private strangers: Record<string, number> = {}

  register(key: string, def: SaverDef, owner: string): Dispose {
    if (this.savers.has(key) && this.savers.get(key)!.owner !== owner) throw new Error(`Saver "${key}" already registered`)
    checkMigrations(`Saver "${key}"`, def.version, def.migrations)
    this.savers.set(key, { ...def, owner })
    return () => {
      if (this.savers.get(key)?.owner === owner) this.savers.delete(key)
    }
  }

  keys(): string[] {
    return [...this.savers.keys()]
  }

  collect(meta: SaveMeta, world: VoxelWorld, worldConfig: Record<string, unknown>, entities: Entities): SaveData {
    const plugins: Record<string, SavedPlugin> = { ...structuredClone(this.orphans) }
    for (const [key, s] of this.savers) {
      if (this.unread[key]) {
        plugins[key] = this.unread[key]
        continue
      }
      try {
        this.lastGood[key] = plugins[key] = { version: s.version, data: structuredClone(s.save()) }
      } catch (e) {
        log.error(`saver "${key}" failed, keeping what it saved before:`, e)
        if (this.lastGood[key]) plugins[key] = this.lastGood[key]
      }
    }
    // read, but whoever read it is gone since (its start threw): the data stays for when it is back
    for (const [key, saved] of Object.entries({ ...this.lastGood, ...this.unread })) plugins[key] ??= saved
    return {
      format: SAVE_FORMAT,
      meta,
      world: encodeWorld(world, worldConfig),
      entities: [...serializeEntities(entities), ...this.lostEntities],
      components: { ...this.strangers, ...componentVersions(entities) },
      plugins,
    }
  }

  /**
   * Current data of every saver (hot reload: plugins keep their state through a reload). Of one that could not read
   * its data it is that data, not what the plugin made up in its place.
   */
  snapshot(): Record<string, SavedPlugin & { owner: string }> {
    const out: Record<string, SavedPlugin & { owner: string }> = {}
    for (const [key, s] of this.savers) {
      try {
        out[key] = this.unread[key] ? { ...this.unread[key], owner: s.owner } : { version: s.version, data: structuredClone(s.save()), owner: s.owner }
      } catch (e) {
        log.error(`saver "${key}" failed:`, e)
      }
    }
    return out
  }

  hasLoaded(owner: string): boolean {
    if (this.loadedKeys.has(owner)) return true
    const prefix = `${owner}:`
    for (const k of this.loadedKeys) if (k.startsWith(prefix)) return true
    return false
  }

  /**
   * Hand snapshot data back to the savers of the given (just reloaded) plugins. A plugin that did not
   * come back (broken code) keeps its data aside — until it does; so does one that cannot read it.
   */
  restore(snapshot: Record<string, SavedPlugin & { owner: string }>, owners: readonly string[]): void {
    const all: Record<string, SavedPlugin & { owner?: string }> = { ...this.lastGood, ...this.unread, ...this.orphans, ...snapshot }
    for (const [key, saved] of Object.entries(all)) {
      const s = this.savers.get(key)
      if (!s) {
        this.orphans[key] = { version: saved.version, data: saved.data }
        continue
      }
      if (!owners.includes(s.owner)) continue
      delete this.orphans[key]
      try {
        s.load(this.read(key, s, saved))
        this.loadedKeys.add(key)
        this.lastGood[key] = { version: saved.version, data: saved.data }
        delete this.unread[key]
      } catch (e) {
        this.unread[key] = { version: saved.version, data: saved.data }
        log.error(`restoring "${key}" after reload failed, its data stays in the save as it was:`, e)
      }
    }
  }

  /** Upgrade old save files to the current format. */
  upgrade(data: SaveData): SaveData {
    return migrateSave(data)
  }

  /** A saver's data as it reads it now: brought up to its version and checked. A copy: the plugin keeps and changes it. */
  private read(key: string, s: SaverDef, saved: SavedPlugin): unknown {
    const data = migrateData(`"${key}"`, structuredClone(saved.data), saved.version, s.version, s.migrations)
    return s.schema ? s.schema.parse(data) : data
  }

  /**
   * Hand each plugin its data (migrated if older), in the order the plugins registered. Returns what failed:
   * that data stays in the save as it was, and the plugin goes on with what it starts with.
   */
  loadPlugins(plugins: Record<string, SavedPlugin>): LoadFailure[] {
    const failed: LoadFailure[] = []
    this.orphans = {}
    this.lastGood = {}
    this.unread = {}
    this.loadedKeys.clear()
    for (const [key, saved] of Object.entries(plugins)) if (!this.savers.has(key)) this.orphans[key] = saved
    for (const [key, s] of this.savers) {
      const saved = plugins[key]
      if (!saved) continue
      try {
        s.load(this.read(key, s, saved))
        this.loadedKeys.add(key)
        this.lastGood[key] = saved
      } catch (e) {
        this.unread[key] = saved
        failed.push({ key, owner: s.owner, reason: e instanceof Error ? e.message : String(e) })
        log.error(`loading "${key}" failed, its data stays in the save as it was:`, e)
      }
    }
    if (Object.keys(this.orphans).length) log.info(`kept data of missing plugins: ${Object.keys(this.orphans).join(', ')}`)
    return failed
  }

  /** Versions of the components in the save being loaded: those nobody defines now are written back as they came. */
  keepComponentVersions(saved: Record<string, number>, entities: Entities): void {
    const known = new Set(entities.componentDefs().map((d) => d.name))
    this.strangers = Object.fromEntries(Object.entries(saved).filter(([name]) => !known.has(name)))
  }

  /** Entities of the loaded save that could not be spawned. */
  keepEntities(list: SavedEntity[]): void {
    this.lostEntities = list
  }

  /** Forget orphans (new game). */
  reset(): void {
    this.orphans = {}
    this.lostEntities = []
    this.lastGood = {}
    this.unread = {}
    this.strangers = {}
    this.loadedKeys.clear()
  }
}
