import { signal } from '@preact/signals'
import type { Dispose } from '../util/disposables'
import { isPadCode, keyName, shownKey, type Device } from './keyNames'
import { TouchGestures } from './touch'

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
  /** Mouse over the game canvas (client pixels); `movedAt` = performance.now() of the last move. */
  readonly pointer = { x: 0, y: 0, inside: false, movedAt: -Infinity }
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
  /** What on-screen buttons show for an action on a touch screen (its icon), instead of a key. */
  private touchLabels = new Map<string, string>()
  /** Zoom factor gathered from pinches since the last `consumePinch()`. */
  private pinch = 1
  /** Two fingers turned a step: the camera rotates (set by the camera). */
  onTwist?: (dir: 1 | -1) => void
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

  /** User/config rebinding. */
  rebind(id: string, keys: string[]): void {
    this.overrides.set(id, keys)
    this.boundKeys = null
    this.shown.value++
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
    if (device === 'touch') {
      const t = this.touchLabels.get(action)
      if (t) return t
    }
    const code = shownKey(this.keysOf(action), device)
    if (device === 'touch' && code === 'Mouse0') return TAP
    return code ? keyName(code) : '—'
  }

  /** The icon an on-screen button shows for an action: key caps show it on a touch screen. */
  setTouchLabel(action: string, label: string | null): void {
    if (label) this.touchLabels.set(action, label)
    else this.touchLabels.delete(action)
    this.shown.value++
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
    this.setDevice('touch')
    if (this.held.has(action)) return
    this.held.add(action)
    this.heldPressed.add(action)
    for (const fn of [...(this.listeners.get(action) ?? [])]) fn()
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
    this.padDown.clear()
    this.stick.x = this.stick.y = 0
    this.look.x = this.look.y = 0
  }

  /**
   * Read the first connected gamepad (call once per tick). Buttons become codes `Pad0`, `Pad1`…
   * (standard mapping: Pad0 = A/Cross, Pad1 = B/Circle, Pad12–15 = d-pad), usable in bindings.
   */
  pollGamepad(): void {
    const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : []
    const pad = [...pads].find((p) => p?.connected)
    this.stick.x = this.stick.y = this.look.x = this.look.y = 0
    const now = new Set<string>()
    if (pad) {
      const [ax = 0, ay = 0, bx = 0, by = 0] = pad.axes
      this.readStick(this.stick, ax, ay)
      this.readStick(this.look, bx, by)
      pad.buttons.forEach((b, i) => b.pressed && now.add(`Pad${i}`))
    }
    // The stick also works as a d-pad in menus: one press each time it is pushed.
    if (this.stick.x > 0.6) now.add('StickRight')
    if (this.stick.x < -0.6) now.add('StickLeft')
    if (this.stick.y > 0.6) now.add('StickDown')
    if (this.stick.y < -0.6) now.add('StickUp')
    // The right one as two buttons (mostly sideways: up and down tilt the camera).
    if (Math.abs(this.look.x) > 0.6 && Math.abs(this.look.x) > Math.abs(this.look.y)) now.add(this.look.x > 0 ? 'LookRight' : 'LookLeft')
    for (const code of now) if (!this.padDown.has(code)) this.pressFn?.(code)
    for (const code of this.padDown) if (!now.has(code)) this.down.delete(code)
    this.padDown = now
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
      if (pad && this.capture?.(code)) return
      if (!this.down.has(code)) {
        this.pressed.add(code)
        for (const [action, fns] of this.listeners) {
          if (this.keysOf(action).includes(code)) {
            for (const fn of [...fns]) fn()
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
      // The game's own keys are the game's, held or tapped, repeats included: a key nobody takes
      // goes on to the browser, and Safari and the macOS app answer it with the "can't do that"
      // beep (walking with WASD beeped on every step). Shortcuts with ⌘, Ctrl or ⌥ stay the system's.
      // (Space on a focused button still presses it)
      const onControl = code === 'Space' && !!(e.target as HTMLElement | null)?.closest?.('button, a, select, summary, [role="button"]')
      if (!e.metaKey && !e.ctrlKey && !e.altKey && !onControl && (this.isBound(code) || e.key.length === 1)) e.preventDefault()
      press(code, e)
    }
    const ku = (e: KeyboardEvent) => this.down.delete(keyCodeOf(e))
    const md = (e: MouseEvent) => {
      // where it was pressed, even if the mouse hasn't moved since something under it came or went
      mm(e)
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
    })
    const pd = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') return
      e.preventDefault() // no emulated mouse events, no browser zoom or scroll
      target.setPointerCapture?.(e.pointerId)
      gestures.twistStep = this.twistStep
      gestures.start(e.pointerId, e.clientX, e.clientY)
    }
    const pm = (e: PointerEvent) => {
      if (e.pointerType === 'touch') gestures.move(e.pointerId, e.clientX, e.clientY)
      else if (e.pointerType === 'mouse' && this.device.value === 'touch') this.setDevice('keyboard') // a real mouse is back
    }
    const pu = (e: PointerEvent) => {
      if (e.pointerType === 'touch') gestures.end(e.pointerId)
    }
    const mu = (e: MouseEvent) => this.down.delete(`Mouse${e.button}`)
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
    const padLost = () => {
      for (const code of this.padDown) this.down.delete(code)
      this.padDown.clear()
      this.stick.x = this.stick.y = 0
      this.look.x = this.look.y = 0
    }
    const mm = (e: MouseEvent) => {
      this.pointer.x = e.clientX
      this.pointer.y = e.clientY
      this.pointer.inside = true
      this.pointer.movedAt = performance.now()
    }
    const ml = () => (this.pointer.inside = false)
    // the right button is the camera's: no browser menu over the picture
    const cm = (e: Event) => e.preventDefault()
    target.addEventListener('contextmenu', cm)
    target.addEventListener('mousemove', mm)
    target.addEventListener('mouseleave', ml)
    window.addEventListener('keydown', kd)
    window.addEventListener('keyup', ku)
    window.addEventListener('blur', blur)
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', vis)
    window.addEventListener('gamepaddisconnected', padLost)
    target.addEventListener('mousedown', md)
    window.addEventListener('mouseup', mu)
    target.addEventListener('wheel', wh, { passive: false })
    target.addEventListener('pointerdown', pd)
    target.addEventListener('pointermove', pm)
    target.addEventListener('pointerup', pu)
    target.addEventListener('pointercancel', pu)
    this.detach = () => {
      target.removeEventListener('contextmenu', cm)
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
      target.removeEventListener('mouseleave', ml)
    }
  }

  dispose(): void {
    this.detach()
  }
}
