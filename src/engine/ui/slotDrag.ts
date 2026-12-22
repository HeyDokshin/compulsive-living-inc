/**
 * Dragging things between cells (pockets, the quick bar, a chest) with a mouse or a finger.
 *
 * A cell gets `cell(box, index, filled)` as its props (`ui.useSlotDrag`). Pressing a filled one and
 * moving starts a drag: a picture of the thing follows the pointer, the cell under it is marked
 * (`data-drop-over`), the one it came from too (`data-dragging`). Let go over a cell — `onMove`; over
 * a place that takes no drops (`data-cl-droparea`: the panel between its cells) or after Esc — nothing
 * happens; anywhere else — `onOut`, if there is one. A press without a move stays a click.
 *
 * While it drags nothing is rendered: the picture and the marks are moved by hand.
 */
import { useEffect, useMemo, useRef } from 'preact/hooks'

export interface SlotRef {
  box: string
  index: number
}

export interface SlotDragOptions {
  /** Let go over another cell. */
  onMove(from: SlotRef, to: SlotRef): void
  /** Let go over the game, outside every panel. Without it that only cancels. */
  onOut?(from: SlotRef): void
}

/** Props for a cell's element. */
export interface SlotDragProps {
  'data-cl-cell': string
  'data-cl-full': true | undefined
  onPointerDown: (e: PointerEvent) => void
}

/** How far (CSS px) the pointer moves before a press becomes a drag: a mouse, a finger. */
const START_MOUSE = 4
const START_TOUCH = 9
/** The picture under the pointer, against the one in the cell. */
const GHOST_SCALE = 1.3

interface Drag {
  opts: { current: SlotDragOptions }
  el: HTMLElement
  from: SlotRef
  pointer: number
  touch: boolean
  x0: number
  y0: number
  ghost: HTMLElement | null
  /** Half the picture's size. */
  half: number
  over: Element | null
}

let drag: Drag | null = null

const refOf = (el: Element): SlotRef | null => {
  const ref = el.getAttribute('data-cl-cell')
  const at = ref ? ref.lastIndexOf(':') : -1
  return ref && at > 0 ? { box: ref.slice(0, at), index: Number(ref.slice(at + 1)) } : null
}

function begin(d: Drag): void {
  const img = d.el.querySelector('img')
  const box = (img ?? d.el).getBoundingClientRect()
  const ghost = document.createElement('div')
  ghost.className = 'cl-drag-ghost'
  const size = box.width * GHOST_SCALE
  ghost.style.width = ghost.style.height = `${size}px`
  if (img) {
    const copy = img.cloneNode() as HTMLImageElement
    copy.removeAttribute('width')
    copy.removeAttribute('height')
    ghost.appendChild(copy)
  }
  document.body.appendChild(ghost)
  d.ghost = ghost
  d.half = size / 2
  d.el.setAttribute('data-dragging', '')
  document.documentElement.setAttribute('data-cl-drag', '')
}

function mark(d: Drag, over: Element | null): void {
  if (over === d.over) return
  d.over?.removeAttribute('data-drop-over')
  over?.setAttribute('data-drop-over', '')
  d.over = over
}

function end(): Drag | null {
  const d = drag
  if (!d) return null
  drag = null
  window.removeEventListener('pointermove', onMove, true)
  window.removeEventListener('pointerup', onUp, true)
  window.removeEventListener('pointercancel', cancelSlotDrag, true)
  window.removeEventListener('blur', cancelSlotDrag)
  mark(d, null)
  d.ghost?.remove()
  d.el.removeAttribute('data-dragging')
  document.documentElement.removeAttribute('data-cl-drag')
  return d
}

function onMove(e: PointerEvent): void {
  const d = drag
  if (!d || e.pointerId !== d.pointer) return
  if (!d.ghost) {
    if (Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < (d.touch ? START_TOUCH : START_MOUSE)) return
    begin(d)
  }
  e.preventDefault()
  d.ghost!.style.transform = `translate(${e.clientX - d.half}px, ${e.clientY - d.half}px)`
  const cell = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-cl-cell]') ?? null
  mark(d, cell === d.el ? null : cell)
}

/** The click a browser sends after the pointer goes up where it went down is not one. */
function swallowClick(): void {
  const stop = (e: Event) => {
    e.stopPropagation()
    e.preventDefault()
  }
  window.addEventListener('click', stop, { capture: true, once: true })
  window.setTimeout(() => window.removeEventListener('click', stop, true), 0)
}

function onUp(e: PointerEvent): void {
  if (!drag || e.pointerId !== drag.pointer) return
  const under = document.elementFromPoint(e.clientX, e.clientY)
  const d = end()!
  if (!d.ghost) return // a click
  swallowClick()
  const cell = under?.closest('[data-cl-cell]')
  const to = cell && cell !== d.el ? refOf(cell) : null
  if (to) d.opts.current.onMove(d.from, to)
  else if (!cell && !under?.closest('[data-cl-droparea]')) d.opts.current.onOut?.(d.from)
}

/** Is something being dragged now (the picture is out)? */
export const slotDragging = (): boolean => !!drag?.ghost

/** Put back what is being dragged (Esc, the window closed). True: something was. */
export function cancelSlotDrag(): boolean {
  return !!end()?.ghost
}

/**
 * Cells whose things can be dragged onto one another. Returns `cell(box, index, filled)`: the props of
 * a cell's element. `box` names the row of cells (the pockets, a chest), so several can share one drag.
 */
export function useSlotDrag(options: SlotDragOptions): (box: string, index: number, filled: boolean) => SlotDragProps {
  const opts = useRef(options)
  opts.current = options
  useEffect(() => () => void (drag?.opts === opts && cancelSlotDrag()), [])
  return useMemo(() => {
    const onPointerDown = (e: PointerEvent) => {
      const el = e.currentTarget as HTMLElement
      const from = refOf(el)
      if (drag || !from || e.button !== 0 || !el.hasAttribute('data-cl-full')) return
      drag = { opts, el, from, pointer: e.pointerId, touch: e.pointerType === 'touch', x0: e.clientX, y0: e.clientY, ghost: null, half: 0, over: null }
      window.addEventListener('pointermove', onMove, true)
      window.addEventListener('pointerup', onUp, true)
      window.addEventListener('pointercancel', cancelSlotDrag, true)
      window.addEventListener('blur', cancelSlotDrag)
    }
    return (box, index, filled) => ({ 'data-cl-cell': `${box}:${index}`, 'data-cl-full': filled || undefined, onPointerDown })
  }, [])
}
