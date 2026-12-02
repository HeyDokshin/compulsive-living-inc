import { signal } from '@preact/signals'
import type { Dispose } from '../util/disposables'
import { isPadCode, keyName, shownKey, type Device } from './keyNames'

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

/** A phone or tablet (the main pointer is a finger): play starts in touch mode. */
const COARSE = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches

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
  deadzone = 0.22

  /** Bumps when bindings or the device in use change (key caps on screen follow). */
  private shown = signal(0)
  /** What the player touched last (read in a component, it stays current). */
  readonly deviceNow = signal<Device>(COARSE ? 'touch' : 'keyboard')
  private device: Device = COARSE ? 'touch' : 'keyboard'
  /** Icons of the on-screen buttons that do actions (shown instead of key caps when playing by touch). */
  private touchIcons = new Map<string, string>()
  setTouchIcon(action: string, icon: string | null): void {
    if (icon) this.touchIcons.set(action, icon)
    else this.touchIcons.delete(action)
    this.shown.value++
  }
  /** Fingers on the screen (pointer id → client position); two of them pinch to zoom. */
  private fingers = new Map<number, { x: number; y: number }>()
  private pinch = 0
  /** Wheel units per pixel of pinch (spread the fingers = zoom in). */
  pinchScale = 4
  /** Asked first about gamepad presses: true = taken (menus). */
  capture?: (code: string) => boolean

  define(id: string, keys: string[], owner: string, label?: string): Dispose {
    this.actions.set(id, { id, owner, keys, label })
    return () => {
      if (this.actions.get(id)?.owner === owner) this.actions.delete(id)
    }
  }

  /** User/config rebinding. */
  rebind(id: string, keys: string[]): void {
    this.overrides.set(id, keys)
    this.shown.value++
  }

  /** All user bindings at once. */
  setBindings(bindings: Record<string, string[]>): void {
    this.overrides = new Map(Object.entries(bindings))
    this.shown.value++
  }

  /** Key cap text of an action for the device in use (read in a component, it stays current). */
  keyLabel(action: string): string {
    this.shown.value
    // fingers have no keys: an on-screen button's icon, a tap for what the pointer does, else nothing
    if (this.device === 'touch') return this.touchIcons.get(action) ?? (this.keysOf(action).includes('Mouse0') ? '👆' : '')
    const code = shownKey(this.keysOf(action), this.device)
    return code ? keyName(code) : '—'
  }

  private setDevice(device: Device): void {
    if (device === this.device) return
    this.device = device
    this.deviceNow.value = device
    this.shown.value++
  }

  /**
   * An on-screen button held or let go: the action's first key goes down or up as if pressed (its
   * listeners run on the way down).
   */
  hold(action: string, down: boolean): void {
    const code = this.keysOf(action)[0]
    if (!code) return
    if (down) this.pressFn?.(code)
    else this.down.delete(code)
  }

  keysOf(id: string): string[] {
    return this.overrides.get(id) ?? this.actions.get(id)?.keys ?? []
  }

  list(): ActionDef[] {
    return [...this.actions.values()].map((a) => ({ ...a, keys: this.keysOf(a.id) }))
  }

  isDown(action: string): boolean {
    return this.keysOf(action).some((k) => this.down.has(k))
  }

  /** True during the tick after the key went down. */
  wasPressed(action: string): boolean {
    return this.keysOf(action).some((k) => this.pressed.has(k))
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
  }

  /**
   * Read the first connected gamepad (call once per tick). Buttons become codes `Pad0`, `Pad1`…
   * (standard mapping: Pad0 = A/Cross, Pad1 = B/Circle, Pad12–15 = d-pad), usable in bindings.
   */
  pollGamepad(): void {
    const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : []
    const pad = [...pads].find((p) => p?.connected)
    this.stick.x = this.stick.y = 0
    const now = new Set<string>()
    if (pad) {
      const [ax = 0, ay = 0] = pad.axes
      const mag = Math.hypot(ax, ay)
      if (mag > this.deadzone) {
        const k = Math.min(1, (mag - this.deadzone) / (1 - this.deadzone)) / mag
        this.stick.x = ax * k
        this.stick.y = ay * k
      }
      pad.buttons.forEach((b, i) => b.pressed && now.add(`Pad${i}`))
    }
    // The stick also works as a d-pad in menus: one press each time it is pushed.
    if (this.stick.x > 0.6) now.add('StickRight')
    if (this.stick.x < -0.6) now.add('StickLeft')
    if (this.stick.y > 0.6) now.add('StickDown')
    if (this.stick.y < -0.6) now.add('StickUp')
    for (const code of now) if (!this.padDown.has(code)) this.pressFn?.(code)
    for (const code of this.padDown) if (!now.has(code)) this.down.delete(code)
    this.padDown = now
  }

  attach(target: HTMLElement): void {
    const isTyping = (e: Event) => {
      const t = e.target as HTMLElement | null
      return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)
    }
    const press = (code: string, e?: Event, device?: Device) => {
      const pad = isPadCode(code)
      this.setDevice(device ?? (pad ? 'gamepad' : this.device === 'touch' && !e ? 'touch' : 'keyboard'))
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
      press(code, e)
    }
    const ku = (e: KeyboardEvent) => this.down.delete(keyCodeOf(e))
    // Pointer events: the mouse as before; one finger is the left button (tap to walk, hold to sneak
    // after it), two fingers pinch to zoom and lift the button so nobody walks off.
    const here = (e: PointerEvent) => {
      this.pointer.x = e.clientX
      this.pointer.y = e.clientY
      this.pointer.inside = true
      this.pointer.movedAt = performance.now()
    }
    const spread = () => {
      const [a, b] = [...this.fingers.values()]
      return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0
    }
    const pd = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') {
        here(e)
        return press(`Mouse${e.button}`, e, 'keyboard')
      }
      e.preventDefault()
      this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (this.fingers.size === 1) {
        here(e)
        press('Mouse0', undefined, 'touch')
      } else {
        this.down.delete('Mouse0')
        this.pinch = spread()
      }
    }
    const pm = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') return here(e)
      const f = this.fingers.get(e.pointerId)
      if (!f) return
      f.x = e.clientX
      f.y = e.clientY
      if (this.fingers.size === 1) here(e)
      else if (this.fingers.size === 2) {
        const now = spread()
        this.wheel -= (now - this.pinch) * this.pinchScale
        this.pinch = now
      }
    }
    const pu = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') return this.down.delete(`Mouse${e.button}`)
      this.fingers.delete(e.pointerId)
      if (!this.fingers.size) this.down.delete('Mouse0')
    }
    const wh = (e: WheelEvent) => {
      this.wheel += e.deltaY
      e.preventDefault()
    }
    const blur = () => {
      this.down.clear()
      this.fingers.clear()
    }
    const ml = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') this.pointer.inside = false
    }
    // the page doesn't scroll or zoom under the fingers: the game takes them
    target.style.touchAction = 'none'
    target.addEventListener('pointermove', pm)
    target.addEventListener('pointerleave', ml)
    window.addEventListener('keydown', kd)
    window.addEventListener('keyup', ku)
    window.addEventListener('blur', blur)
    target.addEventListener('pointerdown', pd)
    window.addEventListener('pointerup', pu)
    window.addEventListener('pointercancel', pu)
    target.addEventListener('wheel', wh, { passive: false })
    this.detach = () => {
      window.removeEventListener('keydown', kd)
      window.removeEventListener('keyup', ku)
      window.removeEventListener('blur', blur)
      target.removeEventListener('pointerdown', pd)
      window.removeEventListener('pointerup', pu)
      window.removeEventListener('pointercancel', pu)
      target.removeEventListener('wheel', wh)
      target.removeEventListener('pointermove', pm)
      target.removeEventListener('pointerleave', ml)
    }
  }

  dispose(): void {
    this.detach()
  }
}
