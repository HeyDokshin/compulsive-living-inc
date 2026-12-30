/** Moving around windows with arrow keys or a gamepad: the nearest thing in a direction. */
export type Dir = 'up' | 'down' | 'left' | 'right'

export interface Box {
  x: number
  y: number
  w: number
  h: number
}

/**
 * Index of the box to go to from `from`, or -1. Things straight ahead win over nearer ones aside:
 * the sideways gap counts several times.
 */
export function nextBox(from: Box, boxes: readonly Box[], dir: Dir): number {
  const horizontal = dir === 'left' || dir === 'right'
  const sign = dir === 'left' || dir === 'up' ? -1 : 1
  const lo = (b: Box, axis: 'x' | 'y') => b[axis]
  const hi = (b: Box, axis: 'x' | 'y') => b[axis] + (axis === 'x' ? b.w : b.h)
  const main = horizontal ? 'x' : 'y'
  const cross = horizontal ? 'y' : 'x'
  const mid = (b: Box, axis: 'x' | 'y') => (lo(b, axis) + hi(b, axis)) / 2
  let best = -1
  let bestScore = Infinity
  boxes.forEach((b, i) => {
    const ahead = (mid(b, main) - mid(from, main)) * sign
    if (ahead <= 1) return
    const gap = Math.max(0, sign > 0 ? lo(b, main) - hi(from, main) : lo(from, main) - hi(b, main))
    const aside = Math.max(0, lo(b, cross) - hi(from, cross), lo(from, cross) - hi(b, cross))
    const score = gap + aside * 4 + Math.abs(mid(b, cross) - mid(from, cross)) * 0.2
    if (score < bestScore) {
      bestScore = score
      best = i
    }
  })
  return best
}

/** (what is written under a sheet has buttons of its own on a gamepad and a keyboard) */
const FOCUSABLE =
  'button:not(:disabled, .cl-act, .cl-act-arrow), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), .cl-slotbox, [tabindex="0"]'

/** Things that can be chosen in the open window (or title screen). */
export function focusables(root: ParentNode): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (e) => e.getClientRects().length > 0 && e.checkVisibility?.({ visibilityProperty: true }) !== false,
  )
}

export const boxOf = (e: Element): Box => {
  const r = e.getBoundingClientRect()
  return { x: r.x, y: r.y, w: r.width, h: r.height }
}

/** The thing chosen among several (the step one is at is `aria-current` as well, but "step": it is told, not chosen). */
export const chosenIn = (root: ParentNode | null | undefined): HTMLElement | null => root?.querySelector<HTMLElement>('[aria-current="true"]') ?? null

/** Move the focus; with nothing focused, from the chosen thing, or take the first. */
export function moveFocus(root: ParentNode, dir: Dir): void {
  const list = focusables(root)
  if (!list.length) return
  let at = list.indexOf(document.activeElement as HTMLElement)
  // (a button pressed with the mouse gave the focus up: on from the chosen thing)
  if (at < 0) at = list.findIndex((e) => e.hasAttribute('aria-current'))
  if (at < 0) return focusFirst(root)
  const others = list.filter((_, i) => i !== at)
  const to = others[nextBox(boxOf(list[at]!), others.map(boxOf), dir)]
  if (!to) return
  to.focus()
  to.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}

export function focusFirst(root: ParentNode): void {
  const list = focusables(root)
  const first = firstOf(list) ?? list[0]
  first?.focus()
}

/** Not a way out or something aside (`data-pad-last` on it or around it). */
export const isContent = (e: HTMLElement): boolean => !e.closest('[data-pad-last]')

/** The thing to begin with: not a way out, rather than a tab what the tab holds, and there the thing already chosen (in a row of choices, the one that is on). */
export function firstOf(list: readonly HTMLElement[]): HTMLElement | undefined {
  const real = list.filter(isContent)
  const held = real.filter((e) => e.getAttribute('role') !== 'tab')
  // (what stands beside a heading is about the whole window: one begins with what is under it)
  const first = held.find((e) => !e.closest('.cl-top, .cl-head, .cl-pane-top')) ?? held[0]
  const on =
    first?.getAttribute('aria-pressed') === 'false' && held.find((e) => e.parentElement === first.parentElement && e.getAttribute('aria-pressed') === 'true')
  return held.find((e) => !!e.getAttribute('aria-current')) ?? (on || first) ?? real.find((e) => e.getAttribute('aria-selected') === 'true') ?? real[0]
}

/** Is the caret in a text field (arrows and Enter belong to it)? */
export function typingIn(e: Element | null): boolean {
  if (!e) return false
  if (e.tagName === 'TEXTAREA' || e.tagName === 'SELECT') return true
  return e.tagName === 'INPUT' && !['checkbox', 'range', 'color', 'button'].includes((e as HTMLInputElement).type)
}

/** What the button that says yes would do now: 'use' — what the sheet names for the thing chosen in it; 'press' — it presses the very thing; 'type' — letters; '' — nothing at all. */
export type Yes = 'use' | 'press' | 'type' | ''

/** …with the focus on `e` (`talk`: words are being said, and it hurries them). */
export function yesOf(e: HTMLElement | null, talk = false): Yes {
  if (!e) return talk ? 'press' : 'use'
  // (a chosen thing that can be used has the button drawn on it: `Go`)
  if (e.hasAttribute('aria-current')) return 'use'
  if (typingIn(e)) return 'type'
  return (e as HTMLInputElement).type === 'range' ? '' : 'press'
}

/** Left / right on a slider: move it like its own keys would. */
export function nudgeSlider(e: HTMLInputElement, dir: 1 | -1): void {
  if (dir > 0) e.stepUp()
  else e.stepDown()
  e.dispatchEvent(new Event('input', { bubbles: true }))
}

/** What moves the choice in a menu. */
export const NAV: Record<string, Dir> = {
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
