/**
 * A mouse over a thing chooses it, but only where it slows down: on its way to a button of the window it crosses other
 * things, and those stay as they are. Nor does a window that opens under a mouse at rest begin with what lies under it.
 */

/** Slower than this (px a millisecond) it is looking at what it is over. */
const SLOW = 0.2
/** Milliseconds without a movement that say the same. */
const REST = 110
/** So long after a turn of the wheel things come under the mouse by themselves (ms). */
const WHEEL = 300

let x = NaN
let y = NaN
let at = 0
let speed = 0
let wheel = -WHEEL
let over: (() => void) | null = null
let timer: ReturnType<typeof setTimeout> | undefined

function choose(): void {
  clearTimeout(timer)
  const fn = over
  over = null
  fn?.()
}

function wait(): void {
  clearTimeout(timer)
  timer = setTimeout(choose, REST)
}

function onMove(e: PointerEvent): void {
  const now = e.timeStamp
  speed = Math.hypot(e.clientX - x, e.clientY - y) / Math.max(1, now - at)
  x = e.clientX
  y = e.clientY
  at = now
}
const onWheel = (e: WheelEvent) => void (wheel = e.timeStamp)

/** Follows the mouse for as long as the interface is there (UiRoot.tsx). Returns the way to stop. */
export function followMouse(): () => void {
  window.addEventListener('pointermove', onMove, true)
  window.addEventListener('wheel', onWheel, { capture: true, passive: true })
  return () => {
    clearTimeout(timer)
    over = null
    window.removeEventListener('pointermove', onMove, true)
    window.removeEventListener('wheel', onWheel, true)
  }
}

/** The handlers of a thing chosen by the mouse. */
export function hovering(onChoose: (e: HTMLElement) => void) {
  return {
    onPointerEnter: (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return
      const el = e.currentTarget as HTMLElement
      over = () => onChoose(el)
      // (it did not move: the window opened under it, or the arrows scrolled the list)
      if (e.clientX !== x || e.clientY !== y || e.timeStamp - wheel < WHEEL) wait()
    },
    onPointerMove: () => {
      if (!over) return
      if (speed > 0 && speed < SLOW) choose()
      else if (speed !== 0) wait()
    },
    onPointerLeave: () => {
      clearTimeout(timer)
      over = null
    },
  }
}
