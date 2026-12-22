import type { ModInfo } from '../../mods/ModManager'
import type { RegistryEntry, RegistryView } from '../../registry/Registry'
import type { Registries } from '../../types'
import { type ZodType, z } from 'zod'
import type { ApiContext } from './context'

/** Registries, content as data and the player's mods. */
export interface ContentApi {
  /** A built-in or plugin registry: `api.registry('blocks')`, `api.registry('fishing:baits')`. */
  registry<K extends keyof Registries & string>(name: K): RegistryView<Registries[K] & RegistryEntry>
  /**
   * The registry of a plugin that may be missing (`optionalDependsOn`): undefined when it is. (When that plugin is in
   * the game and loads later, what is put in waits for it.) To add to the
   * morning notes only if there are any: `api.findRegistry('daily:sections')?.register({…})`.
   */
  findRegistry<K extends keyof Registries & string>(name: K): RegistryView<Registries[K] & RegistryEntry> | undefined

  /** Create a registry other plugins and content packs can add to. Name must be `<plugin id>:<name>`. */
  createRegistry<T extends RegistryEntry>(name: string, schema?: ZodType<T>): RegistryView<T>

  /** Content as data: for tools that show or edit any registry. */
  content: {
    /** Registries described by a schema, with how many entries they have. */
    registries(): Array<{ name: string; owner: string; size: number }>
    /** JSON Schema of a registry's entries (null: it has none). */
    schema(registry: string): Record<string, unknown> | null
    ids(registry: string): string[]
    /** The entry with all changes applied. */
    get(registry: string, id: string): RegistryEntry | undefined
    /** The entry as it is without one mod's changes. */
    without(registry: string, id: string, modId: string): RegistryEntry | undefined
    /** Who registered it: 'content:<pack>' or a plugin id. */
    ownerOf(registry: string, id: string): string | undefined
    /** What is wrong with an entry (empty = fine). */
    check(registry: string, entry: RegistryEntry): string[]
  }

  /** Mods of the player. Only installed ones can be edited. */
  mods: {
    list(): ModInfo[]
    create(m: { id: string; name: string; author?: string; description?: string }): Promise<void>
    read(id: string, path: string): string | undefined
    /** Save a text file of a mod (null removes it); content takes effect at once. */
    write(id: string, path: string, text: string | null): Promise<void>
    /** The mod as a .zip. */
    exportZip(id: string): Promise<Uint8Array>
  }
}

export function createContentApi(ctx: ApiContext): ContentApi {
  const { game, owner, track } = ctx
  /**
   * A plugin's view of a registry. Another plugin's registry outlives that plugin's reload, and what this one puts
   * into it stays; but what it reads there while loading it is built on, so the reading is noted.
   */
  const view = <T extends RegistryEntry>(name: string, registry = game.registries.get<T>(name)): RegistryView<T> => {
    const v = registry.view(owner, track)
    if (!name.includes(':') || name.startsWith(owner + ':')) return v
    const took = ctx.took
    return {
      ...v,
      get: (id) => (took(name), v.get(id)),
      require: (id) => (took(name), v.require(id)),
      has: (id) => (took(name), v.has(id)),
      all: () => (took(name), v.all()),
      ids: () => (took(name), v.ids()),
      tagged: (tag) => (took(name), v.tagged(tag)),
      isTagged: (id, tag) => (took(name), v.isTagged(id, tag)),
      resolve: (ref) => (took(name), v.resolve(ref)),
      matches: (id, ref) => (took(name), v.matches(id, ref)),
      onChange: (fn) => (took(name), v.onChange(fn)),
    }
  }
  return {
    registry: <K extends keyof Registries & string>(name: K) => view<Registries[K] & RegistryEntry>(name),
    findRegistry: <K extends keyof Registries & string>(name: K) => {
      if (game.registries.has(name)) return view<Registries[K] & RegistryEntry>(name)
      // its plugin is in the game and has not loaded yet (the two name each other as optional): what is put in waits for it
      const from = name.slice(0, name.indexOf(':'))
      if (from !== owner && game.plugins.get(from) && game.plugins.get(from)!.enabled !== false) {
        return view<Registries[K] & RegistryEntry>(name, game.registries.ahead<Registries[K] & RegistryEntry>(name, from))
      }
      ctx.took(name) // (looked for it and built without it: it reloads if the registry's plugin comes)
      return undefined
    },
    createRegistry: <T extends RegistryEntry>(name: string, schema?: ZodType<T>) => {
      if (!name.startsWith(owner + ':')) throw new Error(`Registry "${name}" must be namespaced "${owner}:…"`)
      return game.registries.create<T>(name, schema, owner).view(owner, track)
    },
    content: {
      registries: () =>
        game.registries
          .names()
          .map((name) => game.registries.get(name))
          .filter((r) => r.schemaOf)
          .map((r) => ({ name: r.name, owner: r.owner, size: r.size })),
      schema: (name) => {
        const schema = game.registries.get(name).schemaOf
        return schema ? (z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }) as Record<string, unknown>) : null
      },
      ids: (name) => game.registries.get(name).ids(),
      get: (name, id) => game.registries.get(name).get(id),
      without: (name, id, modId) => game.registries.get(name).without(id, `content:${modId}`),
      ownerOf: (name, id) => game.registries.get(name).ownerOf(id),
      check: (name, entry) => game.registries.get(name).check(entry),
    },
    mods: {
      list: () => game.mods.list(),
      create: (m) => game.mods.create(m),
      read: (id, path) => game.mods.read(id, path),
      write: (id, path, text) => game.editMod(id, path, text),
      exportZip: (id) => game.mods.exportZip(id),
    },
  }
}
