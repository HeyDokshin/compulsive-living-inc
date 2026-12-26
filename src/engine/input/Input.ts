import { MouseLook } from './mouseLook'
import { signal } from '@preact/signals'
import type { Dispose } from '../util/disposables'
import { isPadCode, keyName, shownKey, type Device } from './keyNames'
import { TouchGestures } from './touch'
import { pickPad, Repeater } from '../ui/padNav'

const KEY_TO_CODE: Record<string, string> = {
  '`': 'Backquote',
  '~': 'Backquote',
  ё: 'Backquote',
  Ё: 'Backquote',
  ' ': 'Space',
  Enter: 'Enter',
  Escape: 'Escape',
  Tab: 'Tab',
  Shift: 'ShiftLeft',
  Control: 'ControlLeft',
  ArrowUp: 'ArrowUp',
  ArrowDown: 'ArrowDown',
  ArrowLeft: 'ArrowLeft',
  ArrowRight: 'ArrowRight',
}

/** Physical key code; falls back to `key` for synthetic/virtual keyboards that leave `code` empty. */
export function keyCodeOf(e: KeyboardEvent): string {
  if (e.code) return e.code
  const k = e.key
  if (KEY_TO_CODE[k]) return KEY_TO_CODE[k]
  if (/^[a-z]$/i.test(k)) return 'Key' + k.toUpperCase()
  if (/^[0-9]$/.test(k)) return 'Digit' + k
  if (/^F\d{1,2}$/.test(k)) return k
  return k
}

/** Keys that make a shortcut of the key pressed with them. */
const MODIFIER = /^(Meta|Control|Alt)/

/** Key cap of the left button on a touch screen: the finger. */
const TAP = '👆'

export interface ActionDef {
  id: string
  owner: string
  /** `KeyboardEvent.code` values (`KeyW`, `ArrowUp`, `Space`) or `Mouse0`/`Mouse1`/`Mouse2`. */
  keys: string[]
  /** Shown in the settings, where the player can change the key (none = not offered). */
  label?: string
}

/** Held, it turns the camera. */
export const LOOK_BUTTON = 'Mouse2'

/**
 * Actions instead of raw keys: systems ask `isDown('camera:rotateLeft')`,
 * bindings live in config and can be rebound without touching code.
 */
export class Input {
  private actions = new Map<string, ActionDef>()
  private overrides = new Map<string, string[]>()
  private down = new Set<string>()
  private pressed = new Set<string>()
  private listeners = new Map<string, Set<() => void>>()
  private wheel = 0
  private detach: Dispose = () => {}
  private pressFn?: (code: string) => void
  private padDown = new Set<string>()
  private padNext = new Set<string>()
  private padSuppress = new Set<string>()
  /** The gamepad being played (its index). */
  private pad: number | null = null
  /** How a direction held in a menu goes on (s). */
  readonly repeat = { after: 0.4, every: 0.11 }
  private repeater = new Repeater(this.repeat)
  /** The gamepad in use went away. */
  onPadLost?: () => void
  /** Asked before the menus about gamepad presses (the latest first): true = taken. */
  private captures: Array<(code: string) => boolean> = []
  /** Mouse over the game canvas (client pixels); `movedAt` = performance.now() of the last move. */
  readonly pointer = { x: 0, y: 0, inside: false, movedAt: -Infinity }
  /** The mouse captured by the picture to look around with (the camera asks for it in the view from the eyes). */
  readonly mouseLook = new MouseLook(this.pointer)
  /** Left stick of the first gamepad, deadzone applied (x right, y down). */
  readonly stick = { x: 0, y: 0 }
  /** Right stick, likewise. Pushed sideways it is also a press of `LookLeft` / `LookRight`. */
  readonly look = { x: 0, y: 0 }
  deadzone = 0.22

  /** Bumps when bindings or the device in use change (key caps on screen follow). */
  private shown = signal(0)
  /** What the player touched last: keyboard (and mouse), gamepad or a touch screen. */
  readonly device = signal<Device>('keyboard')
  /** Asked first about gamepad presses: true = taken (menus). */
  capture?: (code: string) => boolean
  /** Actions held by on-screen buttons (touch), as if one of their keys were down. */
  private held = new Set<string>()
  private heldPressed = new Set<string>()
  /** Zoom factor gathered from pinches since the last `consumePinch()`. */
  private pinch = 1
  /** The button that holds the look (`LOOK_BUTTON`) came up, told from the event itself. */
  onLookEnd?: () => void
  /** Two fingers turned a step: the camera rotates (set by the camera). */
  onTwist?: (dir: 1 | -1) => void
  /** Two fingers slid up or down, pixels (down is positive): the camera tilts (set by the camera). */
  onTilt?: (dy: number) => void
  /** Told when a press on a touch screen turns out to be the start of a gesture (a second finger). */
  private gestureFns = new Set<() => void>()
  /** Radians two fingers turn for one camera step. */
  twistStep = 0.6

  define(id: string, keys: string[], owner: string, label?: string): Dispose {
    this.actions.set(id, { id, owner, keys, label })
    this.boundKeys = null
    return () => {
      if (this.actions.get(id)?.owner === owner) this.actions.delete(id)
      this.boundKeys = null
    }
  }

  /** Every key some action uses (rebuilt when bindings change). */
  private boundKeys: Set<string> | null = null
  private isBound(code: string): boolean {
    if (!this.boundKeys) {
      this.boundKeys = new Set()
      for (const id of this.actions.keys()) for (const k of this.keysOf(id)) this.boundKeys.add(k)
    }
    return this.boundKeys.has(code)
  }

  /** ⌘, Ctrl or ⌥ is held with the key: the browser's or the system's, unless the player gave that modifier to an action (running with Ctrl). */
  private isShortcut(e: KeyboardEvent, code: string): boolean {
    if (MODIFIER.test(code)) return false
    const free = (name: string) => !this.isBound(`${name}Left`) && !this.isBound(`${name}Right`)
    return (e.metaKey && free('Meta')) || (e.ctrlKey && free('Control')) || (e.altKey && free('Alt'))
  }

  /** All user bindings at once. */
  setBindings(bindings: Record<string, string[]>): void {
    this.overrides = new Map(Object.entries(bindings))
    this.boundKeys = null
    this.shown.value++
  }

  /** Key cap text of an action for the device in use (read in a component, it stays current). */
  keyLabel(action: string): string {
    this.shown.value
    const device = this.device.value
    const code = shownKey(this.keysOf(action), device)
    if (device === 'touch' && code === 'Mouse0') return TAP
    return code ? keyName(code) : '—'
  }

  private setDevice(device: Device): void {
    if (device === this.device.value) return
    this.device.value = device
    this.shown.value++
  }

  /**
   * An on-screen button holds an action down (`down` true) or lets it go: `isDown` is true meanwhile,
   * and the action's listeners run when it goes down, as with one of its keys.
   */
  hold(action: string, down: boolean): void {
    if (!down) {
      this.held.delete(action)
      return
    }
    if (this.held.has(action)) return
    this.held.add(action)
    this.heldPressed.add(action)
    for (const fn of [...(this.listeners.get(action) ?? [])]) {
      try {
        fn()
      } catch (e) {
        console.error(`[input] action "${action}" listener failed`, e)
      }
    }
  }

  /** Zoom factor from pinching since the last call (1 = none). */
  consumePinch(): number {
    const p = this.pinch
    this.pinch = 1
    return p
  }

  keysOf(id: string): string[] {
    return this.overrides.get(id) ?? this.actions.get(id)?.keys ?? []
  }

  list(): ActionDef[] {
    return [...this.actions.values()].map((a) => ({ ...a, keys: this.keysOf(a.id) }))
  }

  isDown(action: string): boolean {
    return this.held.has(action) || this.keysOf(action).some((k) => this.down.has(k))
  }

  /** True during the tick after the key went down. */
  wasPressed(action: string): boolean {
    return this.heldPressed.has(action) || this.keysOf(action).some((k) => this.pressed.has(k))
  }

  /** Immediate callback on press (UI-style actions: open console, rotate camera). */
  on(action: string, fn: () => void): Dispose {
    let set = this.listeners.get(action)
    if (!set) this.listeners.set(action, (set = new Set()))
    set.add(fn)
    return () => set!.delete(fn)
  }

  /** A press that became a two-finger gesture (zoom, turn, tilt): whatever it began should be called off. */
  onGesture(fn: () => void): Dispose {
    this.gestureFns.add(fn)
    return () => void this.gestureFns.delete(fn)
  }

  /** Gamepad presses go to `fn` first (a mode of its own, like the photo mode): true = taken. */
  capturePad(fn: (code: string) => boolean): Dispose {
    this.captures.unshift(fn)
    return () => void (this.captures = this.captures.filter((f) => f !== fn))
  }

  /** Wheel delta accumulated since the last call. */
  consumeWheel(): number {
    const w = this.wheel
    this.wheel = 0
    return w
  }

  endTick(): void {
    this.pressed.clear()
    this.heldPressed.clear()
  }

  /** Clear all held keys, touch holds, and gamepad buttons/stick (used on window blur, tab hide, or gamepad disconnect). */
  clearHeld(): void {
    this.down.clear()
    this.pressed.clear()
    this.held.clear()
    this.heldPressed.clear()
    for (const code of this.padDown) this.padSuppress.add(code)
    this.padDown.clear()
    this.repeater.hold(null, 0)
    this.stick.x = this.stick.y = 0
    this.look.x = this.look.y = 0
  }

  private handlePadLost(goneIndex?: number): void {
    if (goneIndex !== undefined && this.pad !== null && goneIndex !== this.pad) return
    if (goneIndex !== undefined && this.pad === null && this.device.value !== 'gamepad') return
    const wasPad = this.pad !== null
    this.pad = null
    for (const code of this.padDown) this.down.delete(code)
    this.padDown.clear()
    this.padSuppress.clear()
    this.repeater.hold(null, 0)
    this.stick.x = this.stick.y = 0
    this.look.x = this.look.y = 0
    if ((!wasPad && this.device.value !== 'gamepad') || this.device.value !== 'gamepad') return
    this.setDevice('keyboard')
    this.onPadLost?.()
  }

  /**
   * Read the gamepad being played (call once per tick). Buttons become codes `Pad0`, `Pad1`…
   * (standard mapping: Pad0 = A/Cross, Pad1 = B/Circle, Pad12–15 = d-pad), usable in bindings.
   */
  pollGamepad(): void {
    const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : []
    const prevPad = this.pad
    const pad = pickPad(pads, prevPad)
    if (prevPad !== null && !pad) {
      this.handlePadLost()
      return
    }
    this.pad = pad?.index ?? null
    this.stick.x = this.stick.y = this.look.x = this.look.y = 0
    const now = this.padNext
    now.clear()
    let way: string | null = null
    if (pad) {
      const [ax = 0, ay = 0, bx = 0, by = 0] = pad.axes
      this.readStick(this.stick, ax, ay)
      this.readStick(this.look, bx, by)
      for (let i = 0; i < pad.buttons.length; i++) {
        if (!pad.buttons[i]?.pressed) continue
        const code = `Pad${i}`
        now.add(code)
        if (i >= 12 && i <= 15) way = code
      }
    }
    // The stick also works as a d-pad in menus: one press each time it is pushed.
    const { x, y } = this.stick
    if (Math.abs(x) > 0.6 && Math.abs(x) >= Math.abs(y)) {
      way = x > 0 ? 'StickRight' : 'StickLeft'
      now.add(way)
    } else if (Math.abs(y) > 0.6) {
      way = y > 0 ? 'StickDown' : 'StickUp'
      now.add(way)
    }
    // The right one as two buttons (mostly sideways: up and down tilt the camera).
    if (Math.abs(this.look.x) > 0.6 && Math.abs(this.look.x) > Math.abs(this.look.y)) now.add(this.look.x > 0 ? 'LookRight' : 'LookLeft')
    for (const code of this.padSuppress) {
      if (!now.has(code)) this.padSuppress.delete(code)
    }
    for (const code of now) {
      if (this.padSuppress.has(code)) continue
      if (!this.padDown.has(code)) this.pressFn?.(code)
    }
    for (const code of this.padDown) if (!now.has(code)) this.down.delete(code)
    if (this.padSuppress.size > 0) {
      for (const code of this.padSuppress) now.delete(code)
    }
    this.padNext = this.padDown
    this.padDown = now
    // held, a direction goes on through a menu (the game itself sees one press)
    if (way && this.padSuppress.has(way)) way = null
    if (this.repeater.hold(way, performance.now() / 1000)) this.taken(way!)
  }

  private taken(code: string): boolean {
    return this.captures.some((fn) => fn(code)) || !!this.capture?.(code)
  }

  private readStick(out: { x: number; y: number }, x: number, y: number): void {
    const mag = Math.hypot(x, y)
    if (mag <= this.deadzone) return
    const k = Math.min(1, (mag - this.deadzone) / (1 - this.deadzone)) / mag
    out.x = x * k
    out.y = y * k
  }

  attach(target: HTMLElement): void {
    const isTyping = (e: Event) => {
      const t = e.target as HTMLElement | null
      return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)
    }
    const press = (code: string, e?: Event, device?: Device) => {
      const pad = isPadCode(code)
      this.setDevice(device ?? (pad ? 'gamepad' : 'keyboard'))
      if (pad && this.taken(code)) return
      if (!this.down.has(code)) {
        this.pressed.add(code)
        for (const [action, fns] of this.listeners) {
          if (this.keysOf(action).includes(code)) {
            for (const fn of [...fns]) {
              try {
                fn()
              } catch (err) {
                console.error(`[input] action "${action}" listener failed`, err)
              }
            }
            e?.preventDefault()
          }
        }
      }
      this.down.add(code)
    }
    this.pressFn = press
    const kd = (e: KeyboardEvent) => {
      const code = keyCodeOf(e)
      if (isTyping(e) && code !== 'Backquote') return
      // Shortcuts with ⌘, Ctrl or ⌥ stay the system's: they neither act in the game nor hold a key down.
      if (this.isShortcut(e, code)) return
      // The game's own keys are the game's, held or tapped, repeats included: a key nobody takes
      // goes on to the browser, and Safari and the macOS app answer it with the "can't do that"
      // beep (walking with WASD beeped on every step).
      // (Space on a focused button still presses it)
      const onControl = code === 'Space' && !!(e.target as HTMLElement | null)?.closest?.('button, a, select, summary, [role="button"]')
      if (!onControl && (this.isBound(code) || e.key.length === 1)) e.preventDefault()
      // A repeat of a press the game never saw (a window took it and closed): the key is held, nothing is pressed anew.
      if (e.repeat && !this.down.has(code)) return void this.down.add(code)
      press(code, e)
    }
    const ku = (e: KeyboardEvent) => {
      const code = keyCodeOf(e)
      this.down.delete(code)
      // macOS tells of no key let go while ⌘ is held: with it go all the keys of the keyboard
      if (code.startsWith('Meta')) for (const k of this.down) if (!isPadCode(k) && !k.startsWith('Mouse')) this.down.delete(k)
    }
    /** The last button pressed anywhere was the camera's, on the picture. */
    let lookFrom = false
    const anyPress = () => (lookFrom = false)
    const md = (e: MouseEvent) => {
      // where it was pressed, even if the mouse hasn't moved since something under it came or went
      mm(e)
      this.mouseLook.dragFrom(e)
      lookFrom = e.button === 2
      press(`Mouse${e.button}`, e)
    }
    // Fingers on the picture: a press of the left button where the finger is, pinch and twist.
    const gestures = new TouchGestures({
      point: (x, y) => {
        this.pointer.x = x
        this.pointer.y = y
        this.pointer.inside = true
        this.pointer.movedAt = performance.now()
      },
      down: () => press('Mouse0', undefined, 'touch'),
      up: () => this.down.delete('Mouse0'),
      pinch: (f) => (this.pinch *= f),
      twist: (dir) => this.onTwist?.(dir),
      tilt: (dy) => this.onTilt?.(dy),
      gesture: () => {
        for (const fn of this.gestureFns) fn()
      },
    })
    /** The last finger came down on the picture. */
    let onPicture = false
    const pd = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') return
      onPicture = true
      e.preventDefault() // no emulated mouse events, no browser zoom or scroll
      target.setPointerCapture?.(e.pointerId)
      gestures.twistStep = this.twistStep
      gestures.start(e.pointerId, e.clientX, e.clientY)
    }
    // a finger anywhere, the buttons over the picture included
    const anyTouch = (e: PointerEvent) => {
      onPicture = false
      if (e.pointerType === 'touch') this.setDevice('touch')
    }
    // …which opened a window: the click of that finger is not for what has come under it (a key's click, `detail` 0, is its own)
    const strayClick = (e: MouseEvent) => {
      if (onPicture && e.isTrusted && e.detail > 0 && e.target !== target) {
        e.stopImmediatePropagation()
        e.preventDefault()
      }
      onPicture = false
    }
    const pm = (e: PointerEvent) => {
      if (e.pointerType === 'touch') gestures.move(e.pointerId, e.clientX, e.clientY)
    }
    // a real mouse is back (anywhere, the windows included)
    const mouseBack = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && (e.movementX || e.movementY)) this.setDevice('keyboard')
    }
    const pu = (e: PointerEvent) => {
      if (e.pointerType === 'touch') gestures.end(e.pointerId)
    }
    const mu = (e: MouseEvent) => {
      const code = `Mouse${e.button}`
      if (this.down.delete(code) && code === LOOK_BUTTON) this.onLookEnd?.()
    }
    const wh = (e: WheelEvent) => {
      this.wheel += e.deltaY
      e.preventDefault()
    }
    const blur = () => {
      this.clearHeld()
      gestures.cancel()
    }
    const vis = () => {
      if (document.hidden) blur()
    }
    const padLost = (e: Event) => {
      this.handlePadLost((e as GamepadEvent).gamepad?.index)
    }
    const mm = (e: MouseEvent) => {
      if (this.mouseLook.moved(e)) return
      this.pointer.x = e.clientX
      this.pointer.y = e.clientY
      this.pointer.inside = true
      this.pointer.movedAt = performance.now()
    }
    // (over the window: a drag goes on across the interface and past the picture's edge)
    const drag = (e: MouseEvent) => {
      if (this.down.has(LOOK_BUTTON)) this.mouseLook.dragged(e)
    }
    const ml = () => (this.pointer.inside = false)
    // the right button is the camera's: no browser menu over the picture
    const cm = (e: Event) => e.preventDefault()
    // …nor where a drag from it ends, over the interface (Windows opens the menu as the button comes up)
    const strayMenu = (e: Event) => {
      if (!lookFrom || e.target === target) return
      e.preventDefault()
      e.stopPropagation()
    }
    const unlook = typeof document !== 'undefined' ? this.mouseLook.attach(target, document) : () => {}
    target.addEventListener('contextmenu', cm)
    window.addEventListener('contextmenu', strayMenu, true)
    window.addEventListener('mousedown', anyPress, true)
    target.addEventListener('mousemove', mm)
    window.addEventListener('mousemove', drag)
    target.addEventListener('mouseleave', ml)
    window.addEventListener('keydown', kd)
    window.addEventListener('keyup', ku)
    window.addEventListener('blur', blur)
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', vis)
    window.addEventListener('gamepaddisconnected', padLost)
    target.addEventListener('mousedown', md)
    window.addEventListener('mouseup', mu)
    target.addEventListener('wheel', wh, { passive: false })
    window.addEventListener('pointerdown', anyTouch, true)
    window.addEventListener('click', strayClick, true)
    window.addEventListener('pointermove', mouseBack, true)
    target.addEventListener('pointerdown', pd)
    target.addEventListener('pointermove', pm)
    target.addEventListener('pointerup', pu)
    target.addEventListener('pointercancel', pu)
    this.detach = () => {
      unlook()
      target.removeEventListener('contextmenu', cm)
      window.removeEventListener('contextmenu', strayMenu, true)
      window.removeEventListener('mousedown', anyPress, true)
      window.removeEventListener('pointerdown', anyTouch, true)
      window.removeEventListener('click', strayClick, true)
      window.removeEventListener('pointermove', mouseBack, true)
      target.removeEventListener('pointerdown', pd)
      target.removeEventListener('pointermove', pm)
      target.removeEventListener('pointerup', pu)
      target.removeEventListener('pointercancel', pu)
      window.removeEventListener('keydown', kd)
      window.removeEventListener('keyup', ku)
      window.removeEventListener('blur', blur)
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', vis)
      window.removeEventListener('gamepaddisconnected', padLost)
      target.removeEventListener('mousedown', md)
      window.removeEventListener('mouseup', mu)
      target.removeEventListener('wheel', wh)
      target.removeEventListener('mousemove', mm)
      window.removeEventListener('mousemove', drag)
      target.removeEventListener('mouseleave', ml)
    }
  }

  dispose(): void {
    this.detach()
  }
}
