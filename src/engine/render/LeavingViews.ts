import type { Object3D } from 'three'
import { smooth } from '../models/motion'
import type { Entity } from '../types'

/** Seconds a thing takes to shrink away, and to get into the hands of who takes it. */
const SHRINK = 0.22
const TAKE = 0.34
/** How high on them that is (blocks from the feet), how high over the straight way there it is lifted, and how much of it is left at the end. */
const POCKET = 0.62
const LIFT = 0.28
const LEFT = 0.12

interface Leaving {
  view: Object3D
  t: number
  /** The size it had. */
  sx: number
  sy: number
  sz: number
  x: number
  y: number
  z: number
  yaw: number
  to: Object3D | undefined
}

/** Things leave softly: the picture shrinks away, or is lifted into the pockets of who took it. */
export class LeavingViews {
  private list: Leaving[] = []

  constructor(private disposeView: (view: Object3D) => void) {}

  push(view: Object3D, to?: Entity): void {
    const { scale, position, rotation } = view
    this.list.push({ view, t: 0, sx: scale.x, sy: scale.y, sz: scale.z, x: position.x, y: position.y, z: position.z, yaw: rotation.y, to: to?.view })
  }

  advance(dt: number): void {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const l = this.list[i]!
      const { view, to } = l
      l.t += dt
      const k = Math.min(1, l.t / (to ? TAKE : SHRINK))
      let size = 1 - k * k
      if (to) {
        // up off the ground first, then in to the one who takes it (wherever they are by now)
        const way = k * k * (3 - 2 * k)
        const p = to.position
        view.position.set(l.x + (p.x - l.x) * way, l.y + (p.y + POCKET - l.y) * smooth(k * 1.25) + LIFT * 4 * k * (1 - k), l.z + (p.z - l.z) * way)
        view.rotation.y = l.yaw + way * 1.6
        size = 1 - (1 - LEFT) * k * k * k
      }
      view.scale.set(Math.max(0.001, l.sx * size), Math.max(0.001, l.sy * size), Math.max(0.001, l.sz * size))
      if (k < 1) continue
      this.drop(view)
      this.list.splice(i, 1)
    }
  }

  dispose(): void {
    for (const l of this.list) this.drop(l.view)
    this.list.length = 0
  }

  private drop(view: Object3D): void {
    view.removeFromParent()
    this.disposeView(view)
  }
}
