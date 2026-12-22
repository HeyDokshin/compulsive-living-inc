import { signal, type Signal } from '@preact/signals'
import type { Dispose } from '../util/disposables'

/** What a hold takes from the player while it lasts. Any hold makes the moment not `free`. */
export interface HoldOptions {
  /** The HUD fades out (windows and the 'screen' slot stay): a scene, a photo, a close-up. */
  hideHud?: boolean
  /** Keys, clicks and the use key do nothing. */
  controls?: boolean
  /** No walking or falling either: the player is carried (takes the controls too). */
  freeze?: boolean
  /** With `controls`: a walk under way goes on. */
  keepWalk?: boolean
}

export interface Hold extends HoldOptions {
  reason: string
  owner: string
}

/**
 * Who has the player now. Scenes, a ladder, the photo mode and a close-up each take a hold for their own reason
 * and give it back; what they take adds up, and nobody switches another's off. `free` is the one answer to
 * "may something start now" (a morning note, a story's next scene). Pure: tested in tests/engine/control/holds.test.ts.
 */
export class Holds {
  private holds = new Map<string, Hold>()
  private waits = new Set<() => boolean>()
  private heard = new Set<(hold: Hold) => void>()
  /** Some hold takes the controls (a signal: read in components). */
  readonly locked = signal(false)
  /** Some hold carries the player. */
  readonly frozen = signal(false)

  constructor(
    /** Is a window open that pauses the game? */
    private modal: () => boolean,
    /** The HUD's cut-scene mode: on while some hold hides the HUD. */
    readonly cinema: Signal<boolean> = signal(false),
  ) {}

  /** Take the player for `reason` (taken again, it is replaced). Returns the way to give them back. */
  hold(reason: string, owner: string, opts: HoldOptions = {}): Dispose {
    const hold: Hold = { ...opts, controls: opts.controls || opts.freeze, reason, owner }
    this.holds.set(reason, hold)
    this.sync()
    for (const fn of [...this.heard]) fn(hold)
    return () => {
      if (this.holds.get(reason) !== hold) return
      this.holds.delete(reason)
      this.sync()
    }
  }

  /** The moment is not free while `fn()` is true (a tutorial under way: a state, not something taken and given back). */
  wait(fn: () => boolean): Dispose {
    this.waits.add(fn)
    return () => void this.waits.delete(fn)
  }

  /** Hear of every hold as it is taken (the player's body lets go of what it was doing). */
  onHeld(fn: (hold: Hold) => void): Dispose {
    this.heard.add(fn)
    return () => void this.heard.delete(fn)
  }

  /** Nothing has the player: no window, no hold, nothing asked to wait. */
  get free(): boolean {
    if (this.modal() || this.holds.size) return false
    for (const fn of this.waits) if (fn()) return false
    return true
  }

  /** The holds now, for the debug console. */
  list(): Hold[] {
    return [...this.holds.values()]
  }

  private sync(): void {
    let cinema = false
    let locked = false
    let frozen = false
    for (const h of this.holds.values()) {
      cinema ||= !!h.hideHud
      locked ||= !!h.controls
      frozen ||= !!h.freeze
    }
    this.cinema.value = cinema
    this.locked.value = locked
    this.frozen.value = frozen
  }
}
