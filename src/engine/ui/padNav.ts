/** The thinking behind playing with a gamepad (pure, tested in tests/engine/ui/pad-nav.test.ts). */
import type { Box } from './focus'

/** Menus with a gamepad, everywhere the same: B (the right one of the four) says yes, A (the lower one) goes back. */
export const PAD_CONFIRM = 'Pad1'
export const PAD_BACK = 'Pad0'

/** A held direction goes on by itself: after a moment, then again and again. Times in seconds. */
export class Repeater {
  private code: string | null = null
  private next = 0

  constructor(private cfg: { after: number; every: number }) {}

  /** The direction held now (null: none). True = it counts as pressed once more. */
  hold(code: string | null, now: number): boolean {
    if (code !== this.code) {
      this.code = code
      this.next = now + this.cfg.after
      return false
    }
    if (!code || now < this.next) return false
    this.next = now + this.cfg.every
    return true
  }
}

/** What is needed of a `Gamepad`. */
export interface PadLike {
  index: number
  connected: boolean
  mapping: string
  axes: readonly number[]
  buttons: readonly { pressed: boolean }[]
}

/** How far a stick has to go to say "this one is being played". */
const TOUCHED = 0.5

/**
 * The gamepad being played: the one touched last (`current`, until another one is), preferring those
 * the browser understands — other things with sticks (a wheel, a headset) also report as gamepads.
 */
export function pickPad<T extends PadLike>(pads: ArrayLike<T | null | undefined>, current: number | null): T | undefined {
  const touched = (p: T) => {
    for (let i = 0; i < p.buttons.length; i++) if (p.buttons[i]?.pressed) return true
    const axLen = Math.min(4, p.axes.length)
    for (let i = 0; i < axLen; i++) if (Math.abs(p.axes[i] ?? 0) > TOUCHED) return true
    return false
  }
  let hasKnown = false
  let cur: T | undefined
  let first: T | undefined
  let firstTouched: T | undefined
  for (let i = 0; i < pads.length; i++) {
    const p = pads[i]
    if (p?.connected && p.mapping === 'standard') {
      hasKnown = true
      break
    }
  }
  for (let i = 0; i < pads.length; i++) {
    const p = pads[i]
    if (!p?.connected) continue
    if (hasKnown && p.mapping !== 'standard') continue
    if (!first) first = p
    if (p.index === current) cur = p
    if (!firstTouched && touched(p)) firstTouched = p
  }
  if (cur && touched(cur)) return cur
  return firstTouched ?? cur ?? first
}

/** The box closest to where the choice was, or -1: what was chosen is gone. */
export function closestBox(to: Box, boxes: readonly Box[]): number {
  let best = -1
  let bestD = Infinity
  boxes.forEach((b, i) => {
    const d = Math.hypot(b.x + b.w / 2 - to.x - to.w / 2, b.y + b.h / 2 - to.y - to.h / 2)
    if (d < bestD) {
      bestD = d
      best = i
    }
  })
  return best
}

/** The next tab, round and round. */
export function stepTab(count: number, at: number, dir: 1 | -1): number {
  if (count <= 0) return -1
  return at < 0 ? 0 : (at + dir + count) % count
}

/** Text with a letter typed at its end, no longer than `max` (0 or less: any length). */
export function typed(text: string, letter: string, max: number): string {
  return max > 0 && [...text].length >= max ? text : text + letter
}
