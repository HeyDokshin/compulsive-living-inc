import type { Game } from '../../Game'
import type { Dispose } from '../../util/disposables'

/** What every part of a plugin's API is built from. */
export interface ApiContext {
  readonly game: Game
  /** The plugin's id: its namespace and the owner of everything it registers. */
  readonly owner: string
  /** Remember an undo: it runs when the plugin unloads. Returns how to do it now, once: then it is forgotten. */
  track(fn: Dispose): Dispose
  /** A name with the plugin's namespace, unless it has one. */
  ns(name: string): string
  /**
   * The name, if it is the plugin's own (`owner:…` or the owner's id itself); otherwise throws. For every name a
   * plugin creates that others see or a save keeps: two plugins never meet in one, and it is clear whose it is.
   */
  mine(what: string, name: string): string
  /** Is the plugin a part of the game itself (not a mod)? */
  readonly builtIn: boolean
  /**
   * The plugin took a thing by name (`weather:forecast`) or looked for it: while it loads, that makes it built on
   * the thing's plugin, so it reloads with it. Afterwards it costs a flag check.
   */
  took: (name: string) => void
}

/** `name` if it is `owner`'s own (`owner:…`, or the owner's id itself); throws otherwise, saying what to call it. */
export function ownName(owner: string, what: string, name: string): string {
  if (name !== owner && !name.startsWith(`${owner}:`)) throw new Error(`${what} "${name}" of the plugin "${owner}" must be named "${owner}:…"`)
  return name
}
