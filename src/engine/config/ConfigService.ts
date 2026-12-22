import type { ZodType } from 'zod'
import { assignDeep, dropPath, getPath, isPlainObject, sameDeep, setPath, type PlainObject } from '../util/objects'
import type { Dispose } from '../util/disposables'
import { createLogger } from '../util/log'

interface ConfigEntry {
  id: string
  owner: string
  schema: ZodType
  /** Live values. The object identity never changes — mutate in place. */
  values: PlainObject
  listeners: Set<() => void>
}

const log = createLogger('config')

/**
 * Typed, live-tunable configuration.
 * Value priority: schema defaults < config/<id>.json5 < live edits (debug panel / console).
 */
export class ConfigService {
  private entries = new Map<string, ConfigEntry>()
  private files = new Map<string, PlainObject>()
  private globalListeners = new Set<(id: string) => void>()
  private transients = new Map<string, readonly string[]>()

  define<T extends PlainObject>(id: string, schema: ZodType<T>, owner: string): T {
    const existing = this.entries.get(id)
    if (existing && existing.owner !== owner) throw new Error(`Config "${id}" already defined by "${existing.owner}"`)
    const values = existing?.values ?? {}
    const entry: ConfigEntry = { id, owner, schema, values, listeners: existing?.listeners ?? new Set() }
    this.entries.set(id, entry)
    // Re-defining (hot reload) keeps live tweaks; the new schema still strips/validates them.
    this.reparse(entry, existing ? structuredClone(existing.values) : (this.files.get(id) ?? {}))
    return values as T
  }

  undefine(id: string): void {
    this.entries.delete(id)
  }

  get<T extends PlainObject = PlainObject>(id: string): T | undefined {
    return this.entries.get(id)?.values as T | undefined
  }

  schema(id: string): ZodType | undefined {
    return this.entries.get(id)?.schema
  }

  ids(): string[] {
    return [...this.entries.keys()]
  }

  /** Data coming from config/<id>.json5 (on startup and on hot reload). */
  setFileData(id: string, data: PlainObject): void {
    this.files.set(id, data)
    const entry = this.entries.get(id)
    if (entry) this.reparse(entry, data)
  }

  /** Set one value by dotted path, validating the whole config. */
  set(id: string, path: string, value: unknown): void {
    this.setMany(id, { [path]: value })
  }

  /** Set multiple dotted-path values in one clone, validation, and notification. */
  setMany(id: string, patches: Record<string, unknown>): void {
    const entry = this.require(id)
    // (what is set to what it already is costs nothing: no copy, no check, nobody told)
    let same = true
    for (const path in patches) if (!sameDeep(getPath(entry.values, path), patches[path])) same = false
    if (same) return
    const next = structuredClone(entry.values)
    for (const [path, value] of Object.entries(patches)) setPath(next, path, value)
    const r = entry.schema.safeParse(next)
    if (!r.success) throw new Error(r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '))
    this.put(entry, r.data as PlainObject)
  }

  resetToDefaults(id: string): void {
    this.reparse(this.require(id), {})
  }

  resetToFile(id: string): void {
    this.reparse(this.require(id), this.files.get(id) ?? {})
  }

  /**
   * Values that the game itself keeps moving (the hour of the light, while the clock drives it): they are live
   * in the config, but are not what a file should hold, so saving to the file leaves them as the file had them.
   */
  transient(id: string, paths: readonly string[]): void {
    this.transients.set(id, paths)
  }

  /** Call after mutating values directly (e.g. a debug panel binding). */
  notify(id: string): void {
    const entry = this.entries.get(id)
    if (!entry) return
    for (const fn of [...entry.listeners]) {
      try {
        fn()
      } catch (e) {
        log.error(`config "${id}" listener failed:`, e)
        console.error(e)
      }
    }
    for (const fn of [...this.globalListeners]) {
      try {
        fn(id)
      } catch (e) {
        log.error(`global config listener for "${id}" failed:`, e)
        console.error(e)
      }
    }
  }

  onChange(id: string, fn: () => void): Dispose {
    const entry = this.require(id)
    entry.listeners.add(fn)
    return () => entry.listeners.delete(fn)
  }

  onAnyChange(fn: (id: string) => void): Dispose {
    this.globalListeners.add(fn)
    return () => this.globalListeners.delete(fn)
  }

  /** Dev only: persist current values to config/<id>.json5 through the Vite dev server. */
  async saveToFile(id: string): Promise<void> {
    const data = this.forFile(id)
    const res = await fetch(`/__dev/config/${encodeURIComponent(id)}`, { method: 'POST', body: JSON.stringify(data) })
    if (!res.ok) throw new Error(`Saving config "${id}" failed: ${await res.text()}`)
    this.files.set(id, data)
  }

  /** What a file is to hold: the values as they are, but for those the game keeps moving, which stay as the file had them. */
  forFile(id: string): PlainObject {
    const data = structuredClone(this.require(id).values)
    const file = this.files.get(id)
    for (const path of this.transients.get(id) ?? []) {
      const kept = getPath(file, path)
      if (kept === undefined) dropPath(data, path.split('.'))
      else setPath(data, path, kept)
    }
    return data
  }

  /**
   * Read data in place of the values. A value the schema refuses falls back to its default by itself, and is
   * named in the log; the rest of the file stands.
   */
  private reparse(entry: ConfigEntry, data: PlainObject): void {
    let r = entry.schema.safeParse(data)
    if (!r.success) {
      const left = structuredClone(data)
      const refused: string[] = []
      // (taking a refused value away may show another behind it: a few rounds, then the defaults)
      for (let round = 0; !r.success && round < 4; round++) {
        for (const issue of r.error.issues) {
          refused.push(`${issue.path.join('.')}: ${issue.message}`)
          if (issue.path.length) dropPath(left, issue.path)
          else round = 4
        }
        r = entry.schema.safeParse(left)
      }
      log.error(`config/${entry.id}.json5: ${r.success ? 'these values are refused, their defaults stand in' : 'invalid, using defaults'}:`, refused.join('; '))
    }
    const parsed = r.success ? r.data : entry.schema.parse({})
    if (!isPlainObject(parsed)) throw new Error(`Config "${entry.id}" schema must describe an object`)
    this.put(entry, parsed)
  }

  /** Put checked values in place of the live ones; whoever listens is told only if anything is different. */
  private put(entry: ConfigEntry, values: PlainObject): void {
    if (sameDeep(entry.values, values)) return
    assignDeep(entry.values, values)
    this.notify(entry.id)
  }

  private require(id: string): ConfigEntry {
    const e = this.entries.get(id)
    if (!e) throw new Error(`Unknown config "${id}"`)
    return e
  }
}
