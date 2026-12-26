/** The page, as far as capturing the mouse needs it (the browser's `document`). */
export interface LockHost extends EventTarget {
  pointerLockElement: unknown
  exitPointerLock(): void
  createElement?(tag: string): HTMLElement
  body?: { appendChild(el: HTMLElement): unknown }
}

/** Size of the dot in the middle of the picture while the mouse is captured (CSS pixels). */
const DOT = 6

/**
 * The mouse captured by the picture (the browser's pointer lock): no cursor, its movement turns the look instead
 * (the view from the eyes). The pointer then stands in the middle of the picture, under a small dot: a click acts on
 * what is looked at. The browser lets go of the mouse on Escape by itself; `onLost` tells of that, and of any other
 * end to the capture that `release` did not ask for.
 */
export class MouseLook {
  /** Is the mouse captured now? */
  locked = false
  /** Movement gathered, captured or dragged, since whoever looks around last took it (pixels, right and down): they set both back to 0. */
  dx = 0
  dy = 0
  /** The capture ended and nobody here asked for it (Escape, another window in front). */
  onLost?: () => void
  private target: HTMLElement | null = null
  private host: LockHost | null = null
  private letGo = false
  private dot: HTMLElement | null = null

  constructor(private pointer: { x: number; y: number; inside: boolean; movedAt: number }) {}

  /** Start listening: `target` is the picture, `host` the page. Returns how to stop. */
  attach(target: HTMLElement, host: LockHost): () => void {
    this.target = target
    this.host = host
    const change = () => {
      const now = host.pointerLockElement === target
      if (now === this.locked) return
      this.locked = now
      this.dx = this.dy = 0
      this.aim()
      if (!now && !this.letGo) this.onLost?.()
      this.letGo = false
    }
    host.addEventListener('pointerlockchange', change)
    return () => {
      this.release()
      host.removeEventListener('pointerlockchange', change)
      this.dot?.remove()
      this.dot = null
    }
  }

  /** Ask the browser for the mouse (it gives it only after a key or a click of the player's; refused, nothing happens). */
  capture(): void {
    if (this.locked || !this.target?.requestPointerLock) return
    try {
      void Promise.resolve(this.target.requestPointerLock()).catch(() => {})
    } catch {
      // (an old browser throws where a new one rejects)
    }
  }

  /** Give the mouse back. */
  release(): void {
    if (!this.locked) return
    this.letGo = true
    this.host?.exitPointerLock()
  }

  /** The mouse moved (captured): true = taken, the pointer stays in the middle. */
  moved(e: { movementX?: number; movementY?: number }): boolean {
    if (!this.locked) return false
    this.dx += e.movementX ?? 0
    this.dy += e.movementY ?? 0
    this.aim()
    return true
  }

  /** The mouse moved with the look held by its button (not captured: the cursor goes along). */
  dragged(e: { clientX: number; clientY: number; movementX?: number; movementY?: number }): void {
    if (this.locked) return
    // (its own movement goes on at the edge of the screen, where the cursor stands still; Safari does not always tell it)
    this.dx += e.movementX || e.clientX - this.wasX
    this.dy += e.movementY || e.clientY - this.wasY
    this.dragFrom(e)
  }
  /** Where a drag begins. */
  dragFrom(e: { clientX: number; clientY: number }): void {
    this.wasX = e.clientX
    this.wasY = e.clientY
  }
  private wasX = 0
  private wasY = 0

  /** Put the pointer in the middle of the picture, and the dot over it. */
  private aim(): void {
    const dot = this.locked ? (this.dot ??= this.makeDot()) : this.dot
    if (dot) dot.style.display = this.locked ? 'block' : 'none'
    if (!this.locked || !this.target?.getBoundingClientRect) return
    const r = this.target.getBoundingClientRect()
    const p = this.pointer
    p.x = r.left + r.width / 2
    p.y = r.top + r.height / 2
    p.inside = true
    p.movedAt = performance.now()
    if (dot) {
      dot.style.left = `${p.x - DOT / 2}px`
      dot.style.top = `${p.y - DOT / 2}px`
    }
  }

  private makeDot(): HTMLElement | null {
    const host = this.host
    if (!host?.createElement || !host.body) return null
    const dot = host.createElement('div')
    dot.style.cssText = `position:fixed;width:${DOT}px;height:${DOT}px;border-radius:50%;background:#fff;box-shadow:0 0 0 1.5px rgba(0,0,0,.45);opacity:.85;pointer-events:none;z-index:5`
    host.body.appendChild(dot)
    return dot
  }
}
