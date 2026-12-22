import { render, type ComponentType } from 'preact'
import { loadNotices, NOTICES_KEPT, saveNotices, type Notice, type SavedNotice } from './notices'
import { signal, computed, effect } from '@preact/signals'
import { keyName, type Device } from '../input/keyNames'
import { useEffect, useRef, useState } from 'preact/hooks'
import { keyCodeOf } from '../input/Input'
import type { Dispose } from '../util/disposables'
import { PadKeyboard } from './PadKeyboard'
import { closestBox, PAD_BACK, PAD_CONFIRM, stepTab } from './padNav'
import { boxOf, firstOf, isContent, focusFirst, focusables, moveFocus, type Box, nudgeSlider, typingIn, type Dir } from './focus'
import { UI_CSS } from './theme'
import { Holds } from '../control/Holds'
import { glassLook, liquidGlass } from './glass'
import { waveEdge } from './waveEdge'
import { windowPatternFor, type WindowPattern } from './windowPatterns'
import { cancelSlotDrag } from './slotDrag'

/** A toast's icon is a picture (an item icon: data/blob/http URL or a path) or a short text such as an emoji. */
export const isImageUrl = (icon: string): boolean => /^(data:|blob:|https?:|\.{0,2}\/)/.test(icon) || /\.(png|jpe?g|gif|webp|svg)(\?.*)?$/i.test(icon)

/**
 * Places on screen where plugins can put UI. 'hud.top' is the middle of the top edge; 'hud.dock' the
 * tool bar at the bottom (glass buttons and pills side by side: `ui.DockButton`); 'hud.time' the row
 * under the map (the clock between the camera's turn buttons); 'hud.bottom' stands above the tool bar
 * (not clickable).
 */
export type UiSlot =
  'screen' | 'hud.top' | 'hud.topLeft' | 'hud.topRight' | 'hud.bottomLeft' | 'hud.bottom' | 'hud.dock' | 'hud.time' | 'hud.bottomRight' | 'hud.center' | 'menu'
/** Slots of the HUD ('menu' is drawn by the Esc menu). 'screen' covers the whole screen under the rest (overlays, bars). */
export const UI_SLOTS: UiSlot[] = [
  'screen',
  'hud.top',
  'hud.topLeft',
  'hud.topRight',
  'hud.bottomLeft',
  'hud.time',
  'hud.bottom',
  'hud.dock',
  'hud.bottomRight',
  'hud.center',
]

/**
 * How much the HUD shows: 'comfortable' — everything (the full dock, a big map, the clock in the
 * corner); 'minimal' — the tools, a small map and clock, and nothing at all while walking (`hush`).
 */
export type HudLayout = 'comfortable' | 'minimal'

interface SlotEntry {
  key: number
  slot: UiSlot
  order: number
  owner: string
  component: ComponentType
}

export interface WindowDef {
  id: string
  title: string
  component: ComponentType
  /** Pauses player control while open (default true). */
  modal?: boolean
  /** 'dim' (default) blurs the game behind; 'clear' keeps it visible (e.g. a character preview). */
  backdrop?: 'dim' | 'clear'
  /** Where the window sits (default center). */
  align?: 'center' | 'left' | 'right' | 'bottom'
  /** Room for a tool with several columns. */
  wide?: boolean
  /** The quiet motif drifting behind the window's text (default: one chosen from the id). */
  pattern?: WindowPattern
  /** No frame or title: the component draws all of itself (a phone, a card). */
  bare?: boolean
  /** Clicking outside the window closes it (default true). Set false for previews where clicking/dragging interacts with the 3D scene. */
  closeOnBackdrop?: boolean
  /** The action that opens it (its id): its gamepad button closes the window again. */
  key?: string
  /** Show the × close button and allow Esc/A to close (default true; can be a function for dynamic flows). */
  closable?: boolean | (() => boolean)
  /** A or Esc, asked first: true = went a step back inside the window, which stays open. */
  onBack?: () => boolean
}

const NAV: Record<string, Dir> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  Pad12: 'up',
  Pad13: 'down',
  Pad14: 'left',
  Pad15: 'right',
  StickUp: 'up',
  StickDown: 'down',
  StickLeft: 'left',
  StickRight: 'right',
}

/** Gamepad buttons that get out of a window besides A: the left ones (LB, LT, the left stick). */
const CLOSERS = new Set(['Pad4', 'Pad6', 'Pad10'])

interface ToastEntry {
  key: number
  text: string
  icon?: string
  /** On its way out (fading). */
  leaving?: boolean
}

/** Milliseconds things take to leave the screen (windows, toasts): nothing just vanishes. */
const LEAVE_MS = 220

/**
 * Preact UI overlay. Plugins add components to slots and register windows;
 * everything they add is removed automatically when they unload.
 */
export class UiHost {
  private entries = signal<SlotEntry[]>([])
  private windows = signal<Map<string, WindowDef & { owner: string }>>(new Map())
  readonly openId = signal<string | null>(null)
  /** Covers the whole screen (title): the HUD is hidden, windows don't open, game input is paused. */
  readonly cover = signal<{ component: ComponentType; onEscape?: () => void } | null>(null)
  /** A place is loading (a room, the island): the screen is veiled and game input waits. */
  readonly loading = signal<{ title: string; icon: string; key: number; leaving: boolean; ms: number } | null>(null)
  /** The settings are waiting for a key to bind: keys do nothing else. */
  readonly keyCapture = signal(false)
  /** …or for a gamepad button: told which. */
  onPadCapture?: (code: string) => void
  /** The text field the on-screen keyboard is typing into. */
  readonly keyboard = signal<HTMLInputElement | null>(null)
  readonly toasts = signal<ToastEntry[]>([])
  /** Notifications, newest first (the phone shows them). */
  readonly notices = signal<readonly Notice[]>([])
  /** True while a modal window is open — gameplay input should pause. */
  readonly modalOpen = computed(() => {
    if (this.cover.value || this.loading.value) return true
    const id = this.openId.value
    return !!id && (this.windows.value.get(id)?.modal ?? true)
  })
  private counter = 0
  /** Called when Esc is pressed with no window open (the engine opens its menu). */
  onIdleEscape?: () => void
  /** Whoever wants Esc before the menu does (photo mode), the latest first. */
  private escapes: Array<() => boolean> = []
  /** The keys of an action (the engine knows them). */
  keysOf?: (action: string) => readonly string[]
  /** UI sound hook: 'ui:click', 'ui:open', 'ui:close', 'ui:pop'. */
  onSound?: (id: string) => void
  /** Window opened / closed (the engine turns these into events). */
  onWindow?: (id: string, open: boolean) => void

  private root: HTMLElement | null = null

  /** What the gamepad chooses in: the keyboard, the window on top, the title — or an overlay that says so (`data-pad-layer`). */
  private padArea(): HTMLElement | null {
    const root = this.root
    if (!root) return null
    if (this.keyboard.value) return root.querySelector('.cl-padkeys')
    if (this.loading.value) return null
    if (this.cover.value) return root.querySelector('.cl-title .cl-window') ?? root.querySelector('.cl-title')
    if (this.openId.value) return this.modalOpen.value ? root.querySelector('.cl-backdrop:not(.leaving) > *') : null
    return root.querySelector('[data-pad-layer]')
  }

  /** What was chosen last, and where it was (it may be gone by now). */
  private chosen: { area: HTMLElement; box: Box } | null = null
  /** Which thing was chosen in each window when it closed. */
  private places = new Map<string, number>()
  private lookFor = 0

  /** With a gamepad something is always chosen: looked at once things have settled on screen. */
  private watchFocus(): void {
    if (this.lookFor || this.device.value !== 'gamepad') return
    this.lookFor = requestAnimationFrame(() => {
      this.lookFor = 0
      if (this.device.value !== 'gamepad') return
      this.keepFocus()
      this.markChosen()
    })
  }

  private marked: Element | null = null
  /** The ring (`data-chosen`) goes where the focus is — also where the page itself has no focus and `:focus` says nothing. */
  private markChosen(): void {
    const area = this.padArea()
    const now = document.activeElement
    const to = area && now && area.contains(now) ? now : null
    if (area && to) this.chosen = { area, box: boxOf(to) }
    if (to === this.marked) return
    this.marked?.removeAttribute('data-chosen')
    to?.setAttribute('data-chosen', '')
    this.marked = to
  }

  private keepFocus(): void {
    const area = this.padArea()
    if (!area) return
    this.padTabs.value = !!area.querySelector('[role="tab"]')
    const list = focusables(area)
    const now = document.activeElement as HTMLElement | null
    const id = this.openId.value
    const talk = !!area.querySelector('.cl-dialogue')
    if (now && list.includes(now)) {
      if (id && !talk && !this.keyboard.value) this.places.set(id, list.indexOf(now))
      return
    }
    // an overlay over the game that only wants to be asked (a "skip" button)
    if (area.dataset.padLayer === 'quiet') return
    const real = list.filter(isContent)
    if (!real.length) {
      // a line still being said: its answers are on the way
      if (!talk) list[0]?.focus()
      return
    }
    if (this.chosen?.area === area && !talk) return real[closestBox(this.chosen.box, real.map(boxOf))]?.focus()
    const last = id && !talk && !this.keyboard.value ? list[this.places.get(id) ?? -1] : undefined
    const to = last ?? firstOf(list)
    to?.focus()
    to?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }

  /** The right stick scrolls what is chosen's list (-1…1 of `speed` pixels a second). */
  padScroll(y: number, dt: number, speed: number): void {
    if (!y || Math.abs(y) < 0.05 || this.device.value !== 'gamepad' || (!this.openId.value && !this.cover.value && !this.keyboard.value)) return
    const area = this.padArea()
    if (!area) return
    const scrolls = (e: HTMLElement) => e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(e).overflowY)
    let e = document.activeElement as HTMLElement | null
    if (!e || !area.contains(e)) e = null
    while (e && e !== area && !scrolls(e)) e = e.parentElement
    const what = e && scrolls(e) ? e : [area, ...area.querySelectorAll<HTMLElement>('*')].find(scrolls)
    if (what) what.scrollTop += y * speed * dt
  }

  /** The on-screen keyboard is done: back to the field. */
  endTyping(): void {
    const field = this.keyboard.value
    this.keyboard.value = null
    field?.focus()
  }

  /**
   * Menus without a mouse: arrows or the d-pad move between things, Enter / Space / B choose, A goes
   * back, X is the second choice (a right click), LB and RB go through tabs. True = the key was for the menu.
   */
  navigate(code: string): boolean {
    const taken = this.choose(code)
    if (taken) this.watchFocus()
    return taken
  }

  private choose(code: string): boolean {
    const root = this.root
    if (!root) return false
    const modal = this.modalOpen.value
    const pad = /^(Pad|Stick|Look)/.test(code)
    const area = this.padArea()
    if (!modal && !area) return false
    // an overlay over the game is the gamepad's alone, and only choosing: the rest of it goes on
    if (!modal && !pad) return false
    if (!area) return pad
    const now = document.activeElement as HTMLElement | null
    const inside = !!now && area.contains(now)
    const typing = inside && typingIn(now)
    const dir = NAV[code]
    if (dir) {
      if (typing && !pad) return false // the caret moves
      if (inside && now instanceof HTMLInputElement && now.type === 'range' && (dir === 'left' || dir === 'right')) nudgeSlider(now, dir === 'right' ? 1 : -1)
      else moveFocus(area, dir)
      return true
    }
    if (code === 'Enter' || code === 'Space' || code === 'NumpadEnter' || code === PAD_CONFIRM) {
      if (typing && code !== PAD_CONFIRM) return false // types, or sends its form
      const text = area.querySelector<HTMLElement>('.cl-dialogue[data-typing]')
      if (text)
        text.click() // the whole line at once
      else if (typing && now instanceof HTMLInputElement) this.keyboard.value = now
      else if (inside && focusables(area).includes(now!)) now!.click()
      else focusFirst(area)
      return true
    }
    if (this.keyboard.value) {
      if (code === PAD_BACK) area.querySelector<HTMLElement>('[data-pad-erase]')?.click()
      else if (code === 'Pad9') this.endTyping()
      return pad
    }
    if (!modal) return false
    if (code === PAD_BACK) {
      this.back()
      return true
    }
    if ((code === 'Pad4' || code === 'Pad5') && this.turnTab(area, code === 'Pad5' ? 1 : -1)) return true
    if (CLOSERS.has(code) || (code.startsWith('Pad') && this.openWindow?.key && this.keysOf?.(this.openWindow.key).includes(code))) {
      if (this.cover.value) this.back()
      else this.leave()
      return true
    }
    if (code === 'Pad2' && inside) {
      now!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))
      return true
    }
    if (code === 'Pad9' && !this.cover.value) {
      this.leave()
      return true
    }
    return pad // nothing else of the pad gets through to the game
  }

  /** The next tab of the window (its innermost row of tabs); false: it has none. */
  private turnTab(area: HTMLElement, dir: 1 | -1): boolean {
    const all = [...area.querySelectorAll<HTMLElement>('[role="tab"]')]
    const row = all.filter((t) => t.parentElement === all.at(-1)!.parentElement)
    const to =
      row[
        stepTab(
          row.length,
          row.findIndex((t) => t.getAttribute('aria-selected') === 'true'),
          dir,
        )
      ]
    if (!to) return false
    to.click()
    // another page: begin at its beginning
    this.chosen = null
    if (this.openId.value) this.places.delete(this.openId.value)
    const now = document.activeElement as HTMLElement | null
    if (now && area.contains(now)) now.blur()
    return true
  }

  /** Ask `fn` when Esc is pressed with no window open: true means it was for it, and no menu opens. */
  captureEscape(fn: () => boolean): Dispose {
    this.escapes.unshift(fn)
    return () => void (this.escapes = this.escapes.filter((x) => x !== fn))
  }

  /** Esc or A: out of the window, or the title's own way back. */
  back(): void {
    if (this.keyboard.value) return this.endTyping()
    if (this.cover.value) this.cover.value.onEscape?.()
    else if (this.openId.value) {
      if (this.openWindow?.onBack?.()) return
      this.leave()
    } else if (!this.escapes.some((fn) => fn())) this.onIdleEscape?.()
  }

  /** Close the open window, if it may be closed. */
  private leave(): void {
    const c = this.openWindow?.closable
    if (c === undefined || (typeof c === 'function' ? c() : c)) this.close()
  }

  /** Cut-scene mode: the HUD fades out (windows and the 'screen' slot stay). On while some hold hides the HUD. */
  readonly cinema = signal(false)
  /** Who has the player now (scenes, a ladder, the photo mode): see `control/Holds.ts`. */
  readonly holds = new Holds(() => this.modalOpen.value, this.cinema)
  /** Played with fingers: bigger targets everywhere (`data-touch` on the root). */
  readonly touch = signal(false)
  /** What one plays with (`data-device` on the root: a gamepad always shows what is chosen). */
  readonly device = signal<Device>('keyboard')
  /** The window has tabs (the hint at the bottom names their buttons). */
  readonly padTabs = signal(false)
  /** Everything on the HUD shows, quiet parts included (`ui.Quiet`) — e.g. while the phone is out. */
  readonly peek = signal(false)
  /** How much the HUD shows (`data-layout` on the root). */
  readonly layout = signal<HudLayout>('comfortable')
  /** The HUD steps aside for a while (walking in the minimal layout); hints, toasts and windows stay. */
  readonly hush = signal(false)

  /**
   * Veil the screen for a loading (a soft circle closes over it, the place's name in the middle).
   * Resolves once the screen is covered; call `unveil` when the new place is ready.
   */
  veil(title: string, icon: string, ms: number): Promise<void> {
    this.close()
    this.loading.value = { title, icon, key: ++this.counter, leaving: false, ms }
    return new Promise((resolve) => window.setTimeout(resolve, ms))
  }

  /** The circle opens on the new place. */
  unveil(ms: number): void {
    const l = this.loading.value
    if (!l || l.leaving) return
    this.loading.value = { ...l, leaving: true, ms }
    window.setTimeout(() => {
      if (this.loading.value?.key === l.key) this.loading.value = null
    }, ms)
  }

  /** Is a window with this id registered? */
  hasWindow(id: string): boolean {
    return this.windows.value.has(id)
  }

  private teardown: Array<() => void> = []

  mount(parent: HTMLElement): void {
    this.dispose()
    if (!document.getElementById('cl-ui-style')) {
      const style = document.createElement('style')
      style.id = 'cl-ui-style'
      style.textContent = UI_CSS
      document.head.appendChild(style)
    }
    const root = document.createElement('div')
    root.className = 'cl-ui'
    this.root = root
    const onFocusIn = () => this.watchFocus()
    const observer = new MutationObserver(() => this.watchFocus())
    observer.observe(root, { childList: true, subtree: true })
    root.addEventListener('focusin', onFocusIn)
    this.teardown.push(
      // a scene is playing: the HUD steps aside (only the 'screen' slot and windows stay)
      effect(() => {
        if (this.cinema.value) root.dataset.cinema = ''
        else delete root.dataset.cinema
      }),
      effect(() => {
        if (this.peek.value) root.dataset.peek = ''
        else delete root.dataset.peek
      }),
      effect(() => {
        if (this.touch.value) root.dataset.touch = ''
        else delete root.dataset.touch
      }),
      effect(() => {
        root.dataset.device = document.documentElement.dataset.device = this.device.value
        if (this.device.value === 'gamepad') this.watchFocus()
      }),
      // the renderer draws the glass: the CSS stand-ins under registered elements step aside
      effect(() => {
        if (liquidGlass.value) root.dataset.lglass = ''
        else delete root.dataset.lglass
      }),
      effect(() => {
        const look = glassLook.value
        for (const name in look) document.documentElement.style.setProperty(name, look[name]!)
      }),
      effect(() => {
        root.dataset.layout = this.layout.value
        if (this.hush.value) root.dataset.hush = ''
        else delete root.dataset.hush
      }),
      () => {
        observer.disconnect()
        root.removeEventListener('focusin', onFocusIn)
        render(null, root)
        root.remove()
      },
    )
    parent.appendChild(root)
    render(<Root host={this} />, root)
  }

  dispose(): void {
    for (const fn of this.teardown.splice(0).reverse()) fn()
    this.root = null
  }

  slot(slot: UiSlot, component: ComponentType, owner: string, order = 0): Dispose {
    const entry: SlotEntry = { key: ++this.counter, slot, order, owner, component }
    this.entries.value = [...this.entries.value, entry].sort((a, b) => a.order - b.order || a.key - b.key)
    return () => {
      this.entries.value = this.entries.value.filter((e) => e !== entry)
    }
  }

  window(def: WindowDef, owner: string): Dispose {
    const map = new Map(this.windows.value)
    map.set(def.id, { ...def, owner })
    this.windows.value = map
    return () => {
      const m = new Map(this.windows.value)
      if (m.get(def.id)?.owner === owner) m.delete(def.id)
      this.windows.value = m
      if (this.openId.value === def.id) {
        this.openId.value = null
        this.onWindow?.(def.id, false)
      }
    }
  }

  open(id: string): void {
    this.keyboard.value = null
    if (this.cover.value || !this.windows.value.has(id) || this.openId.value === id) return
    const prev = this.openId.value
    this.openId.value = id
    if (prev) this.onWindow?.(prev, false)
    this.onSound?.('ui:open')
    this.onWindow?.(id, true)
  }

  close(): void {
    const id = this.openId.value
    if (!id) return
    this.openId.value = null
    this.onSound?.('ui:close')
    this.onWindow?.(id, false)
  }

  toggle(id: string): void {
    if (this.openId.value === id) this.close()
    else this.open(id)
  }

  toast(text: string, opts: { icon?: string; ms?: number } = {}): void {
    const entry: ToastEntry = { key: ++this.counter, text, icon: opts.icon }
    this.onSound?.('ui:pop')
    this.toasts.value = [...this.toasts.value, entry].slice(-4)
    const ms = opts.ms ?? 2200
    setTimeout(
      () => {
        this.toasts.value = this.toasts.value.map((t) => (t === entry ? { ...t, leaving: true } : t))
      },
      Math.max(0, ms - LEAVE_MS),
    )
    setTimeout(() => {
      this.toasts.value = this.toasts.value.filter((t) => t.key !== entry.key)
    }, ms)
  }

  /** A notification for the phone (no toast): the phone's button shows how many are unread. */
  notify(text: string, opts: { icon?: string } = {}): void {
    const entry: Notice = { key: ++this.counter, text, icon: opts.icon, at: Date.now(), read: false }
    this.onSound?.('ui:pop')
    this.notices.value = [entry, ...this.notices.value].slice(0, NOTICES_KEPT)
  }

  /** The notifications for a save (`engine:notices`). */
  saveNotices(): SavedNotice[] {
    return saveNotices(this.notices.value)
  }

  /** Back from a save; `null` — a new island, none. */
  loadNotices(data: unknown): void {
    this.notices.value = loadNotices(data, () => ++this.counter)
  }

  /** Every notification read (the phone was looked at). */
  readNotices(): void {
    if (this.notices.value.some((n) => !n.read)) this.notices.value = this.notices.value.map((n) => (n.read ? n : { ...n, read: true }))
  }

  /** Components put into a slot. */
  inSlot(slot: UiSlot): SlotEntry[] {
    return this.entries.value.filter((e) => e.slot === slot)
  }

  /** For rendering. */
  get allEntries() {
    return this.entries.value
  }
  get openWindow() {
    const id = this.openId.value
    return id ? this.windows.value.get(id) : undefined
  }
}

/** A window on screen: open, or on its way out (`leaving`, not interactive). */
function WindowView({ host, win, leaving }: { host: UiHost; win: WindowDef; leaving?: boolean }) {
  const canClose = win.closable === undefined ? true : typeof win.closable === 'function' ? win.closable() : win.closable
  return (
    <div
      class={`cl-backdrop${win.backdrop === 'clear' ? ' clear' : ''}${win.align && win.align !== 'center' ? ' ' + win.align : ''}${leaving ? ' leaving' : ''}`}
      onPointerDown={(e) => !leaving && canClose && win.closeOnBackdrop !== false && e.target === e.currentTarget && host.close()}
    >
      {win.bare ? (
        <div class="cl-bare" role="dialog" aria-label={win.title}>
          <win.component />
        </div>
      ) : (
        <div
          class={`cl-window${win.wide ? ' wide' : ''}`}
          ref={waveEdge}
          data-pattern={win.pattern ?? windowPatternFor(win.id)}
          role="dialog"
          aria-label={win.title}
        >
          <div class="cl-window-inner">
            <div class="cl-window-title">
              <span>{win.title}</span>
              {canClose && (
                <button class="cl-close" aria-label="Закрыть" onClick={() => host.close()}>
                  ×
                </button>
              )}
            </div>
            <div class="cl-window-body">
              <win.component />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function HudSlots({ host }: { host: UiHost }) {
  const entries = host.allEntries
  return (
    <>
      {UI_SLOTS.map((slot) => (
        <div key={slot} class={`cl-slot cl-slot-${slot}`}>
          {entries
            .filter((e) => e.slot === slot)
            .map((e) => (
              <e.component key={e.key} />
            ))}
        </div>
      ))}
    </>
  )
}

function WindowLayer({ host }: { host: UiHost }) {
  const win = host.openWindow
  // the window that just closed stays a moment, fading out (same key so its component stays mounted instead of remounting)
  const [gone, setGone] = useState<WindowDef | null>(null)
  const last = useRef<WindowDef | undefined>(undefined)
  useEffect(() => {
    const prev = last.current
    last.current = win
    if (!prev || prev === win) return
    setGone(prev)
    const t = window.setTimeout(() => setGone(null), LEAVE_MS)
    return () => window.clearTimeout(t)
  }, [win])
  const shownWindows: Array<{ def: WindowDef; leaving: boolean }> = []
  if (gone && gone.id !== win?.id) shownWindows.push({ def: gone, leaving: true })
  if (win) shownWindows.push({ def: win, leaving: false })
  return (
    <>
      {shownWindows.map((w) => (
        <WindowView key={w.def.id} host={host} win={w.def} leaving={w.leaving} />
      ))}
      {win && <PadHints host={host} />}
    </>
  )
}

function KeyboardLayer({ host }: { host: UiHost }) {
  return host.keyboard.value ? <PadKeyboard field={host.keyboard.value} onDone={() => host.endTyping()} /> : null
}

function LoadingLayer({ host }: { host: UiHost }) {
  return host.loading.value ? <Loading veil={host.loading.value} /> : null
}

function ToastLayer({ host }: { host: UiHost }) {
  return (
    <div class="cl-toasts">
      {host.toasts.value.map((t) => (
        <div key={t.key} class={`cl-toast${t.leaving ? ' leaving' : ''}`}>
          {t.icon && (isImageUrl(t.icon) ? <img src={t.icon} alt="" /> : <span class="cl-toast-icon">{t.icon}</span>)}
          {t.text}
        </div>
      ))}
    </div>
  )
}

function Root({ host }: { host: UiHost }) {
  const cover = host.cover.value
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.repeat || host.keyCapture.value) return
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return
      // One owner for Esc: put back what is being dragged, close the open window, or (nothing open) ask for the menu.
      if (!cancelSlotDrag()) host.back()
      e.stopImmediatePropagation()
    }
    const onNav = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || host.keyCapture.value) return
      const code = keyCodeOf(e)
      if (code === 'Tab' && host.cover.value) return e.stopImmediatePropagation() // the browser's own way around
      if (e.repeat && !(code in NAV)) return
      if (!host.navigate(code)) return
      e.preventDefault()
      e.stopImmediatePropagation()
    }
    const onClick = (e: PointerEvent) => {
      if ((e.target as HTMLElement | null)?.closest?.('.cl-ui button:not(.cl-cell:empty), .cl-ui .cl-slotbox')) host.onSound?.('ui:click')
    }
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('keydown', onNav, true)
    window.addEventListener('pointerdown', onClick, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('keydown', onNav, true)
      window.removeEventListener('pointerdown', onClick, true)
    }
  }, [host])
  if (cover)
    return (
      <>
        <cover.component />
        <PadHints host={host} />
        <KeyboardLayer host={host} />
      </>
    )
  return (
    <>
      <HudSlots host={host} />
      <WindowLayer host={host} />
      <KeyboardLayer host={host} />
      <LoadingLayer host={host} />
      <ToastLayer host={host} />
    </>
  )
}

/** What the gamepad's buttons do in a window, along the bottom (with a gamepad only). */
function PadHints({ host }: { host: UiHost }) {
  if (host.device.value !== 'gamepad') return null
  const typing = !!host.keyboard.value
  return (
    <div class="cl-padhints" aria-hidden="true">
      <b>{keyName(PAD_CONFIRM)}</b> выбрать
      <b>{keyName(PAD_BACK)}</b> {typing ? 'стереть' : 'назад'}
      {typing && (
        <>
          <b>Start</b> готово
        </>
      )}
      {!typing && host.padTabs.value && (
        <>
          <b>LB</b>
          <b class="more">RB</b> вкладки
        </>
      )}
    </div>
  )
}

/** The loading veil: a circle closes over the screen, the place's name bobs in the middle, dots go round. */
function Loading({ veil }: { veil: { title: string; icon: string; key: number; leaving: boolean; ms: number } }) {
  return (
    <div key={veil.key} class={`cl-loading${veil.leaving ? ' leaving' : ''}`} style={{ '--cl-veil-ms': `${veil.ms}ms` }} aria-live="polite">
      <div class="cl-loading-card">
        <div class="cl-loading-icon">{veil.icon}</div>
        <div class="cl-loading-title">{veil.title}</div>
        <div class="cl-loading-dots" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
      </div>
    </div>
  )
}
