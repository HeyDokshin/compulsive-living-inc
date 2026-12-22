import type { Entity } from '../types'
import type { Dispose } from '../util/disposables'
import { createLogger } from '../util/log'

/** Something somebody did: a fish caught, a thing made, a word with a neighbour. */
export interface Deed {
  /** What kind of thing was done: `catch`, `craft`, `talk`, a mod's `mymod:dance`. */
  kind: string
  /** How much of it (things picked, bells earned); 1 unless said. */
  count: number
  /** Who did it. None: it was the player's doing anyway (a sale, a purchase). */
  actor?: Entity
  /** What it was done to or with: the item, the recipe, the neighbour, the window. */
  id?: string
  /** The registry `id` is from (`items`, `interactions`): a task may then ask by tag (`tag`, `ids: ['#core:digs']`). */
  of?: string
  /** More that a task may ask about, by name: `{ kind: 'fish' }`, `{ recipe: 'crafting:bonfire' }`. */
  facts?: Readonly<Record<string, string>>
}

/** What a plugin says of a deed: the kind apart, all of it may be left out. */
export type DeedReport = Partial<Omit<Deed, 'kind'>>

/** The registries a deed's `id` may be looked up in, for its tags. */
export interface DeedRegistries {
  has(name: string): boolean
  get(name: string): { isTagged(id: string, tag: string): boolean; matches(id: string, ref: string): boolean }
}

const log = createLogger('deeds')

/**
 * One place where deeds are told and heard. The plugin that owns an action says it was done; whoever counts
 * progress (tasks, stories, festivals) listens here and not to each plugin's own events, so a new activity,
 * a mod's too, counts everywhere at once. Nothing is kept: who counts keeps their own count.
 */
export class Deeds {
  private listeners: Array<(deed: Deed) => void> = []

  constructor(private registries: DeedRegistries) {}

  did(kind: string, what: DeedReport = {}): void {
    const deed: Deed = { ...what, kind, count: what.count ?? 1 }
    if (!(deed.count > 0)) return
    for (const fn of this.listeners) {
      try {
        fn(deed)
      } catch (e) {
        log.error(`a listener of "${kind}" failed`, e)
      }
    }
  }

  on(fn: (deed: Deed) => void): Dispose {
    this.listeners = [...this.listeners, fn]
    return () => void (this.listeners = this.listeners.filter((x) => x !== fn))
  }

  /** Was it the player's doing (theirs, or nobody's in particular)? */
  byPlayer(deed: Deed): boolean {
    return !deed.actor || !!deed.actor.player
  }

  /**
   * Is the deed what a task asks for? `params` is the task's own description, as content writes it. What it
   * says and the deed knows must agree; what the deed knows nothing of is not the deed's to answer:
   * - `tag`: the deed's `id` has the tag in its registry;
   * - `ids`: the `id` is one of them, or has one of their tags (`#core:digs`);
   * - `place`: the `id` is in that place (`house` for `house:main`);
   * - a name among the deed's `facts`: the same value.
   */
  fits(deed: Deed, params: Readonly<Record<string, unknown>> | undefined): boolean {
    if (!params) return true
    const reg = deed.of && this.registries.has(deed.of) ? this.registries.get(deed.of) : null
    for (const [key, want] of Object.entries(params)) {
      if (key === 'ids') {
        if (!Array.isArray(want)) continue
        if (deed.id === undefined || !want.some((ref) => (reg ? reg.matches(deed.id!, String(ref)) : ref === deed.id))) return false
      } else if (typeof want !== 'string') continue
      else if (key === 'tag') {
        if (deed.id === undefined || !reg?.isTagged(deed.id, want)) return false
      } else if (key === 'place') {
        if (deed.id === undefined || !(deed.id === want || deed.id.startsWith(`${want}:`))) return false
      } else if (deed.facts && key in deed.facts && deed.facts[key] !== want) return false
    }
    return true
  }
}
