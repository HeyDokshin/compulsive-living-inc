import { toggleCalendar } from '../../time/Clock'
import type { HudLayout, UiSlot, WindowDef } from '../../ui/UiHost'
import type { PortraitOptions } from '../../render/Portraits'
import type { Entity } from '../../types'
import type { Notice } from '../../ui/notices'
import type { ItemView } from '../../render/ItemView'
import type { Dispose } from '../../util/disposables'
import type { Hold, HoldOptions } from '../../control/Holds'
import type { ReadonlySignal, Signal } from '@preact/signals'
import type { ComponentType } from 'preact'
import type { ApiContext } from './context'

/** The screen: HUD slots, windows, messages; the player's settings. */
export interface UiApi {
  /** Preact UI: HUD slots, windows, toasts, item icons. */
  ui: {
    /** Put a component on screen. `order` sorts within the slot. */
    slot(slot: UiSlot, component: ComponentType, opts?: { order?: number }): void
    /** Register a window (opened with `open(id)` / `toggle(id)`; Esc closes). */
    window(def: WindowDef): void
    open(id: string): void
    close(): void
    toggle(id: string): void
    /** Take Esc when no window is open: `fn` returns true if it was for it (no menu then). Returns the undo. */
    captureEscape(fn: () => boolean): Dispose
    /** A short message on top. `icon`: an image URL (an item icon) or a short text such as an emoji. */
    toast(text: string, opts?: { icon?: string; ms?: number }): void
    /** News for the phone instead of a toast (achievements, tasks, letters…): kept until read. */
    notify(text: string, opts?: { icon?: string }): void
    /** The notifications, newest first. */
    readonly notices: ReadonlySignal<readonly Notice[]>
    /** Mark them all read (the phone was looked at). */
    readNotices(): void
    /** True while a modal window is open — pause gameplay input. */
    readonly modalOpen: ReadonlySignal<boolean>
    /** The window open now (its id), if any. */
    readonly openId: ReadonlySignal<string | null>
    /** Cut-scene mode: the HUD is faded out (windows and the 'screen' slot stay). On while a hold hides the HUD (`api.control.hold`). */
    readonly cinema: ReadonlySignal<boolean>
    /** Show every quiet part of the HUD (`ui.Quiet`) — e.g. while the phone is out. */
    readonly peek: Signal<boolean>
    /** How much the HUD shows: 'comfortable' (all of it) or 'minimal' (tools, a small map and clock). */
    readonly layout: Signal<HudLayout>
    /** Set true and the HUD steps aside for a while (hints, toasts and windows stay) — walking in the minimal layout. */
    readonly hush: Signal<boolean>
    /** Bring the calendar card out (or put it away), as a tap on the clock does. */
    toggleCalendar(): void
    /** Is a window with this id registered (some plugin may be missing)? */
    hasWindow(id: string): boolean
    /** Icon (data URL) of an item, drawn from its model. `px`: larger than a cell's, for a thing being looked at. */
    itemIcon(id: string, px?: number): Promise<string>
    /**
     * A character's portrait (data URL) drawn from its `model`, as the island shows it: `of` — the face (default), the
     * 'bust', the 'legs', the 'back' or the 'whole' of them; `px` across (128). Kept by its look: ask on every render.
     */
    portrait(model: NonNullable<Entity['model']>, opts?: PortraitOptions): Promise<string>
    /** The same of a model that is no item (a fountain, a landmark), `px` wide. */
    modelIcon(ref: string, px: number, from?: 'iso' | 'front'): Promise<string>
    /** The item to be turned about by hand, for `ui.Turntable`; null: it has no model of its own, show its icon. Dispose of it. */
    itemView(id: string): Promise<ItemView | null>
  }

  /** Settings a plugin adds (registry `options`), as the player chose them on this device. */
  /** Who has the player now: scenes, a ladder, the photo mode. What they take adds up; nobody switches another's off. */
  control: {
    /**
     * Take the player for a while, for a reason of the plugin's own (`ladder:climb`): hide the HUD, take the
     * controls, carry the player. Returns the way to give them back; a plugin's holds end with it.
     */
    hold(reason: string, opts?: HoldOptions): Dispose
    /** The moment is not `free` while `fn()` is true: a tutorial under way, something that is a state and not a hold. */
    wait(fn: () => boolean): Dispose
    /** Hear of every hold as it is taken. */
    onHeld(fn: (hold: Hold) => void): Dispose
    /** Nothing has the player: no window, no hold, nothing asked to wait. The time to start something of one's own. */
    readonly free: boolean
    /** Some hold takes the controls (read in components: it follows a signal). */
    readonly locked: boolean
    /** Some hold carries the player: no walking or falling. */
    readonly frozen: boolean
  }

  options: {
    /** Current value (read in a component or `effect`, it stays current). */
    get(id: string): string | boolean
  }
}

export function createUiApi(ctx: ApiContext): UiApi {
  const { game, owner, track } = ctx
  return {
    ui: {
      slot: (slot, component, opts) => void track(game.ui.slot(slot, component, owner, opts?.order)),
      window: (w) => void track(game.ui.window(w, owner, ctx.mine('Window', w.id))),
      open: (id) => game.ui.open(id),
      close: () => game.ui.close(),
      toggle: (id) => game.ui.toggle(id),
      captureEscape: (fn) => track(game.ui.captureEscape(fn)),
      toast: (text, opts) => game.ui.toast(text, opts),
      notify: (text, opts) => game.ui.notify(text, opts),
      notices: game.ui.notices,
      readNotices: () => game.ui.readNotices(),
      modalOpen: game.ui.modalOpen,
      openId: game.ui.openId,
      cinema: game.ui.cinema,
      peek: game.ui.peek,
      layout: game.ui.layout,
      hush: game.ui.hush,
      toggleCalendar,
      hasWindow: (id) => game.ui.hasWindow(id),
      itemIcon: (id, px) => game.icons.item(id, px),
      portrait: (model, opts) => game.icons.portrait(model, opts),
      modelIcon: (ref, px, from) => game.icons.model(ref, px, from),
      itemView: (id) => game.icons.itemView(id),
    },
    control: {
      hold: (reason, opts) => track(game.ui.holds.hold(ctx.mine('Hold', reason), owner, opts)),
      wait: (fn) => track(game.ui.holds.wait(fn)),
      onHeld: (fn) => track(game.ui.holds.onHeld(fn)),
      get free() {
        return game.ui.holds.free
      },
      get locked() {
        return game.ui.holds.locked.value
      },
      get frozen() {
        return game.ui.holds.frozen.value
      },
    },
    options: {
      get: (id) => game.options.get(id, game.optionDefs.get(id)?.default ?? false),
    },
  }
}
