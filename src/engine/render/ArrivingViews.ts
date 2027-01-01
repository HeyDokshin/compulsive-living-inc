import type { Object3D } from 'three'

/** Seconds a new thing takes to grow in. */
const GROW = 0.32
/** More than this at once is no arrival: a whole island that appears (a session starts) is just there. */
const MANY = 6

/** New things grow in, one by one, instead of being there from one frame to the next. */
export class ArrivingViews {
  /** View → seconds since it appeared. */
  private readonly growing = new Map<Object3D, number>()
  private readonly born: Object3D[] = []

  add(view: Object3D): void {
    this.born.push(view)
  }

  forget(view: Object3D): void {
    this.growing.delete(view)
  }

  /** Once a frame, after everything new was added and placed (eased; no allocations per frame beyond the lists). */
  advance(dt: number): void {
    if (this.born.length && this.born.length <= MANY) for (const v of this.born) this.growing.set(v, 0)
    this.born.length = 0
    for (const [view, t] of this.growing) {
      const k = Math.min(1, (t + dt) / GROW)
      // ease out with a little overshoot
      const s = 1 + 2.2 * Math.pow(k - 1, 3) + 1.2 * Math.pow(k - 1, 2)
      view.scale.setScalar(Math.max(0.001, s))
      if (k >= 1) {
        view.scale.setScalar(1)
        this.growing.delete(view)
      } else this.growing.set(view, t + dt)
    }
  }

  clear(): void {
    this.growing.clear()
    this.born.length = 0
  }
}
