import type { Game } from '../../Game'

/** What every part of a plugin's API is built from. */
export interface ApiContext {
  readonly game: Game
  /** The plugin's id: its namespace and the owner of everything it registers. */
  readonly owner: string
  /** Remember an undo: it runs when the plugin unloads. Returns it. */
  track<T extends () => void>(fn: T): T
  /** A name with the plugin's namespace, unless it has one. */
  ns(name: string): string
}
