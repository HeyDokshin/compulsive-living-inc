import { render, type ComponentType } from 'preact'
import { loadNotices, NOTICES_KEPT, saveNotices, type Notice, type SavedNotice } from './notices'
import { signal, computed, effect } from '@preact/signals'
import { t } from '../i18n/i18n'
import type { Device } from '../input/keyNames'
import type { Dispose } from '../util/disposables'
import { closestBox, PAD_BACK, PAD_CONFIRM, stepTab } from './padNav'
import { NAV, boxOf, chosenIn, firstOf, isContent, focusFirst, focusables, moveFocus, type Box, nudgeSlider, typingIn, yesOf } from './focus'
import { UI_CSS } from './theme'
import { Holds } from '../control/Holds'
import { Feel } from './feel'
import { glassLook, liquidGlass } from './glass'
import { cancelSlotDrag } from './slotDrag'
import { goes, lookAction, PAD_OF, runAction, sheetActions, stepBack, yes } from './actions'
import { Toasts } from './toasts'
import { UiRoot } from './UiRoot'
import type { VeilState } from './Veil'
import { LEAVE_MS, type WindowDef } from './WindowLayer'
import { type UiSlot } from './slots'

export type { UiSlot, WindowDef }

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

/** Which page of a window is open: by its tabs. */
const pageOf = (area: HTMLElement): string => [...area.querySelectorAll('[role="tab"][aria-selected="true"]')].map((t) => t.textContent).join('|')

/** Gamepad buttons that get out of a window besides A: the left ones (LB, LT, the left stick). */
const CLOSERS = new Set(['Pad4', 'Pad6', 'Pad10'])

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
  readonly loading = signal<VeilState | null>(null)
  /** The settings are waiting for a key to bind: keys do nothing else. */
  readonly keyCapture = signal(false)
  /** …or for a gamepad button: told which. */
  onPadCapture?: (code: string) => void
  /** The text field the on-screen keyboard is typing into. */
  readonly keyboard = signal<HTMLInputElement | null>(null)
  /** Notifications, newest first (the phone shows them). */
  readonly notices = signal<readonly Notice[]>([])
  /** True while a modal window is open — gameplay input should pause. */
  readonly modalOpen = computed(() => {
    if (this.cover.value || this.loading.value) return true
    const id = this.openId.value
    return !!id && (this.windows.value.get(id)?.modal ?? true)
  })
  private counter = 0
  private said = new Toasts(
    () => ++this.counter,
    LEAVE_MS,
    () => this.onSound?.('ui:pop'),
  )
  /** Short messages: those on the screen, then those that wait for their turn. */
  readonly toasts = this.said.list
  /** Called when Esc is pressed with no window open (the engine opens its menu). */
  onIdleEscape?: () => void
  /** Whoever wants Esc before the menu does (photo mode), the latest first. */
  private escapes: Array<() => boolean> = []
  /** The keys of an action (the engine knows them). */
  keysOf?: (action: string) => readonly string[]
  /** UI sound hook: 'ui:open', 'ui:close', 'ui:pop', and those of `feel`. */
  onSound?: (id: string) => void
  /** What pressing and choosing sound like. */
  readonly feel = new Feel((id) => this.onSound?.(id))
  /** Window opened / closed (the engine turns these into events). */
  onWindow?: (id: string, open: boolean) => void

  private root: HTMLElement | null = null

  /** What the gamepad chooses in: the keyboard, the window on top, the title — or an overlay that says so (`data-pad-layer`). */
  private padArea(): HTMLElement | null {
    const root = this.root
    if (!root) return null
    if (this.keyboard.value) return root.querySelector('.cl-padkeys')
    if (this.loading.value) return this.loading.value.asks ? root.querySelector('.cl-loading') : null
    if (this.cover.value) return root.querySelector('.cl-title .cl-sheet-stand') ?? root.querySelector('.cl-title')
    if (this.openId.value) return this.modalOpen.value ? root.querySelector('.cl-backdrop:not(.leaving) > *') : null
    return root.querySelector('[data-pad-layer]')
  }

  /** What was chosen last, and where it was (it may be gone by now). */
  private chosen: { area: HTMLElement; box: Box } | null = null
  /** Which thing was chosen in each window when it closed, and on which of its pages (the names of the open tabs). */
  private places = new Map<string, { at: number; page: string }>()
  private lookFor = 0
  /** A window or a page of it was opened, and nothing was chosen in it by the player yet. */
  private begins = false
  /** What was chosen is gone: seen once. */
  private lost = false

  /** With a gamepad something is always chosen: looked at once things have settled on screen. */
  private watchFocus(): void {
    if (this.lookFor || this.device.value !== 'gamepad') return
    // (after the frame, as effects run: a page that says itself where to begin has said it by then)
    this.lookFor = requestAnimationFrame(() =>
      window.setTimeout(() => {
        this.lookFor = 0
        if (this.device.value !== 'gamepad') return
        if (this.keepFocus()) this.markChosen()
        else this.watchFocus()
      }),
    )
  }

  private marked: Element | null = null
  /** The ring (`data-chosen`) goes where the focus is — also where the page itself has no focus and `:focus` says nothing. */
  private markChosen(): void {
    const area = this.padArea()
    const now = document.activeElement as HTMLElement | null
    const to = area && now && area.contains(now) ? now : null
    if (area && to) this.chosen = { area, box: boxOf(to) }
    yes.value = yesOf(to, !!area?.querySelector('.cl-dialogue'))
    if (to === this.marked) return
    this.marked?.removeAttribute('data-chosen')
    to?.setAttribute('data-chosen', '')
    this.marked = to
  }

  /** Is something chosen? False: not yet — what was is gone, and the page may have its own say in a moment. */
  private keepFocus(): boolean {
    const area = this.padArea()
    if (!area) return true
    this.padTabs.value = !!area.querySelector('[role="tab"]')
    const list = focusables(area)
    const now = document.activeElement as HTMLElement | null
    // (the title's own list is a place to come back to as well, from its pages)
    const id = this.openId.value ?? (area.classList.contains('cl-title') ? 'title' : null)
    const talk = !!area.querySelector('.cl-dialogue')
    const real = list.filter(isContent)
    const held = real.filter((e) => e.getAttribute('role') !== 'tab')
    const place = id && !talk && !this.keyboard.value ? this.places.get(id) : undefined
    const last = place?.page === pageOf(area) ? list[place.at] : undefined
    const lost = !(now && list.includes(now))
    if (!lost) {
      this.lost = false
      // just opened, at its very beginning: back to where one was the last time (a page that begins elsewhere knows why);
      // or on a tab for want of anything else, and here is what the tab holds
      const better = !this.begins ? undefined : now === firstOf(held) ? last : now!.getAttribute('role') === 'tab' ? (last ?? firstOf(held)) : undefined
      if (held.length) this.begins = false
      if (better && better !== now) this.choosing(better)
      else if (id && !this.begins && !talk && !this.keyboard.value) this.places.set(id, { at: list.indexOf(now), page: pageOf(area) })
      return true
    }
    // an overlay over the game that only wants to be asked (a "skip" button)
    if (area.dataset.padLayer === 'quiet') return true
    if (!this.lost && list.length) {
      this.lost = true
      return false
    }
    this.lost = false
    if (!real.length) {
      // a line still being said: its answers are on the way
      if (!talk) list[0]?.focus()
    } else if (this.chosen?.area === area && !talk) {
      const near = held.length ? held : real
      near[closestBox(this.chosen.box, near.map(boxOf))]?.focus()
    } else {
      if (held.length) this.begins = false
      this.choosing(last ?? firstOf(list))
    }
    return true
  }

  private choosing(e: HTMLElement | undefined): void {
    e?.focus()
    e?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }

  /** The right stick turns what the sheet has for it, or scrolls what is chosen's list (-1…1 of `speed` pixels a second). */
  padLook(x: number, y: number, dt: number, speed: number): void {
    if (this.openId.value && lookAction(x, y, dt)) return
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
    this.begins = false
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
    // an overlay over the game is the gamepad's alone, and only choosing: the rest of it goes on (`data-pad-asks`: it waits
    // for an answer, which the arrows and Enter of a keyboard give as well)
    if (!modal && !pad && !area?.hasAttribute('data-pad-asks')) return false
    if (!area) return pad
    const now = document.activeElement as HTMLElement | null
    const inside = !!now && area.contains(now)
    const typing = inside && typingIn(now)
    // (with the focus on a button of its own, B presses that button, not what the sheet does with the thing chosen in it)
    const presses = inside && code === PAD_CONFIRM && yesOf(now) === 'press'
    if (modal && !typing && !presses && !this.keyboard.value && !this.cover.value && runAction(code)) return true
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
      else if (inside && focusables(area).includes(now!)) {
        this.feel.pressed(now)
        now!.click()
      } else if (code !== PAD_CONFIRM && goes()) chosenIn(area)?.click()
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
    // (the button that opened it closes it again, but for Y and X: they are the sheet's own, and it may have nothing for them now)
    const own = !this.openWindow?.bare && (code === PAD_OF.y || code === PAD_OF.x)
    if (CLOSERS.has(code) || (!own && code.startsWith('Pad') && this.openWindow?.key && this.keysOf?.(this.openWindow.key).includes(code))) {
      this.back()
      return true
    }
    if (code === 'Pad2' && inside) {
      now!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))
      return true
    }
    if (code === 'Pad9' && !this.cover.value) {
      this.back()
      return true
    }
    return pad // nothing else of the pad gets through to the game
  }

  /** Tab goes through the open window or the title as in any page (unless it is the key that window opened with). */
  get tabMoves(): boolean {
    if (this.cover.value) return true
    const key = this.openWindow?.key
    return this.modalOpen.value && !(key && this.keysOf?.(key).includes('Tab'))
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
    this.feel.pressed(to)
    to.click()
    // another page: begin at its beginning
    this.chosen = null
    this.begins = true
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

  /** Esc pressed in `at`. False: a field outside the UI has it (the developer console). */
  escape(at: HTMLElement | null): boolean {
    const field = at?.tagName === 'INPUT' || at?.tagName === 'TEXTAREA'
    if (field && !this.root?.contains(at)) return false
    // Out of a text field first (sliders and ticks take no text). Then one owner for Esc: put back what is
    // being dragged, close the open window, or (nothing open) ask for the menu.
    if (field && typingIn(at)) at!.blur()
    else if (!cancelSlotDrag()) this.back()
    return true
  }

  /** Esc or A: out of the window, or the title's own way back. */
  back(): void {
    if (this.keyboard.value) return this.endTyping()
    // (nothing opens under a closed veil)
    if (this.loading.value && !this.cover.value) return
    if (this.cover.value) this.cover.value.onEscape?.()
    else if (this.openId.value) {
      if (stepBack() || this.openWindow?.onBack?.()) return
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
   * Resolves once the screen is covered; call `unveil` when the new place is ready. `after`: it starts so much later (ms).
   */
  async veil(title: string, icon: string, ms: number, after = 0): Promise<void> {
    this.close()
    if (after > 0) await new Promise((resolve) => window.setTimeout(resolve, after))
    this.loading.value = { title, icon, key: ++this.counter, leaving: false, ms }
    return new Promise((resolve) => window.setTimeout(resolve, ms))
  }

  /** The place did not come: the veil stays, says so, and offers what can be done. Which of them was chosen. */
  askVeiled(text: string, choices: readonly string[]): Promise<number> {
    return new Promise((resolve) => {
      const l = this.loading.value
      if (!l) return resolve(-1)
      const choose = (n: number) => {
        if (this.loading.value?.key === l.key) this.loading.value = { ...this.loading.value, asks: undefined }
        resolve(n)
      }
      this.loading.value = { ...l, asks: { text, choices, choose } }
    })
  }

  /** The circle opens on the new place. */
  unveil(ms: number): void {
    const l = this.loading.value
    if (!l || l.leaving) return
    this.loading.value = { ...l, asks: undefined, leaving: true, ms }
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
    const onFocusIn = (e: FocusEvent) => {
      this.feel.chose(e.target as Element | null)
      this.watchFocus()
    }
    // a button of the HUD pressed with the mouse keeps no focus: Space, which runs, would press it again. Nor does one
    // beside the thing chosen in a window: Enter is for that thing
    const onMouseUp = () => {
      const now = document.activeElement as HTMLElement | null
      if (!now || !root.contains(now) || typingIn(now)) return
      const chosen = this.modalOpen.value && chosenIn(this.padArea())
      if (!this.modalOpen.value || (now.tagName === 'BUTTON' && chosen && chosen !== now)) now.blur()
    }
    window.addEventListener('mouseup', onMouseUp, true)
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
        if (this.openWindow && !this.openWindow.bare) root.dataset.sheet = ''
        else delete root.dataset.sheet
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
        else yes.value = 'use'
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
        window.removeEventListener('mouseup', onMouseUp, true)
        root.removeEventListener('focusin', onFocusIn)
        render(null, root)
        root.remove()
      },
    )
    parent.appendChild(root)
    render(<UiRoot host={this} />, root)
  }

  dispose(): void {
    for (const fn of this.teardown.splice(0).reverse()) fn()
    this.said.clear()
    this.root = null
  }

  slot(slot: UiSlot, component: ComponentType, owner: string, order = 0): Dispose {
    const entry: SlotEntry = { key: ++this.counter, slot, order, owner, component }
    this.entries.value = [...this.entries.value, entry].sort((a, b) => a.order - b.order || a.key - b.key)
    return () => {
      this.entries.value = this.entries.value.filter((e) => e !== entry)
    }
  }

  window(def: WindowDef, owner: string, id = def.id): Dispose {
    const map = new Map(this.windows.value)
    // (its properties, not a spread copy: a title that is a getter stays one)
    const own = Object.getOwnPropertyDescriptors({ id, owner })
    map.set(id, Object.create(null, { ...Object.getOwnPropertyDescriptors(def), ...own }) as WindowDef & { owner: string })
    this.windows.value = map
    return () => {
      const m = new Map(this.windows.value)
      if (m.get(id)?.owner === owner) m.delete(id)
      this.windows.value = m
      if (this.openId.value === id) {
        this.openId.value = null
        this.onWindow?.(id, false)
      }
    }
  }

  /** A window's title in the language of the moment. */
  titleOf(win: WindowDef): string {
    return t(win.title)
  }

  open(id: string): void {
    this.keyboard.value = null
    if (this.cover.value || !this.windows.value.has(id) || this.openId.value === id) return
    const prev = this.openId.value
    sheetActions.value = [] // the last window's, still fading: this one has its own to name
    this.openId.value = id
    this.begins = true
    if (prev) this.onWindow?.(prev, false)
    this.feel.settle()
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
    this.said.say(text, opts)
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
