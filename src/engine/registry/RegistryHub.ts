import type { ZodType } from 'zod'
import { Registry, assertId, type RegistryEntry } from './Registry'

/**
 * Owns every registry. Engine registries use plain names (`blocks`); plugin ones are namespaced (`fishing:baits`).
 * A plugin's registry is there before its plugin loads and after it unloads: meanwhile it is `idle` (nobody finds it
 * by name), and what other plugins put into it waits there. So adding to another plugin's registry does not depend on
 * which of the two loads first, and the one that added needs no reload when the registry's plugin reloads.
 */
export class RegistryHub {
  private registries = new Map<string, Registry<RegistryEntry>>()
  /** Registries whose plugin is not loaded (yet, or any more): kept for what others put into them. */
  private idle = new Set<string>()

  create<T extends RegistryEntry>(name: string, schema: ZodType<T> | undefined, owner: string): Registry<T> {
    if (owner !== 'engine') assertId(name, 'registry name')
    const kept = this.registries.get(name)
    if (kept && this.idle.has(name) && kept.owner === owner) {
      this.idle.delete(name)
      kept.reschema(schema as ZodType<RegistryEntry> | undefined)
      return kept as unknown as Registry<T>
    }
    if (kept) throw new Error(`Registry "${name}" already exists`)
    const r = new Registry<T>(name, schema, owner)
    this.registries.set(name, r as unknown as Registry<RegistryEntry>)
    return r
  }

  get<T extends RegistryEntry = RegistryEntry>(name: string): Registry<T> {
    const r = this.idle.has(name) ? undefined : this.registries.get(name)
    if (!r) throw new Error(`Unknown registry "${name}". Known: ${this.names().join(', ')}`)
    return r as unknown as Registry<T>
  }

  has(name: string): boolean {
    return this.registries.has(name) && !this.idle.has(name)
  }

  names(): string[] {
    return [...this.registries.keys()].filter((name) => !this.idle.has(name))
  }

  /**
   * The registry `owner` is going to create, to put things into ahead of it. Idle until then: `has` and `get` do not see it.
   */
  ahead<T extends RegistryEntry>(name: string, owner: string): Registry<T> {
    let r = this.registries.get(name)
    if (!r) {
      assertId(name, 'registry name')
      r = new Registry<RegistryEntry>(name, undefined, owner)
      this.registries.set(name, r)
      this.idle.add(name)
    }
    return r as unknown as Registry<T>
  }

  /** Undo everything an owner contributed; registries it created go idle. */
  removeOwner(owner: string): void {
    for (const [name, r] of this.registries) {
      r.removeOwner(owner)
      if (r.owner === owner) this.idle.add(name)
    }
  }
}
