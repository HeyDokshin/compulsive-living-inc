import { toggleCalendar } from '../../time/Clock'
import type { HudLayout, UiSlot, WindowDef } from '../../ui/UiHost'
import type { Notice } from '../../ui/notices'
import type { Dispose } from '../../util/disposables'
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
    /** Cut-scene mode: set true and the HUD fades out (windows and the 'screen' slot stay). */
    readonly cinema: Signal<boolean>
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
    /** Icon (data URL) of an item, drawn from its model. */
    itemIcon(id: string): Promise<string>
  }

  /** Settings a plugin adds (registry `options`), as the player chose them on this device. */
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
      window: (w) => void track(game.ui.window({ ...w, id: ctx.mine('Window', w.id) }, owner)),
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
      itemIcon: (id) => game.icons.item(id),
    },
    options: {
      get: (id) => game.options.get(id, game.optionDefs.get(id)?.default ?? false),
    },
  }
}
