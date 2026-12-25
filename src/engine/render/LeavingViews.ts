import type { Object3D } from 'three'
import { smooth } from '../models/motion'
import type { Entity } from '../types'
import type { Prop } from './Batches'

/** Seconds a thing takes to shrink away, and to get into the hands of who takes it. */
const SHRINK = 0.22
const TAKE = 0.34
/** How high on them that is (blocks from the feet) and how far before their middle, how high over the straight way there it is lifted, and how much of it is left at the end. */
const POCKET = 0.5
const BEFORE = 0.24
const LIFT = 0.12
const LEFT = 0.1

/** Where a picture is drawn as it goes. */
type Place = (x: number, y: number, z: number, yaw: number, size: number) => void

interface Leaving {
  t: number
  x: number
  y: number
  z: number
  yaw: number
  to: Object3D | undefined
  place: Place
  over: () => void
}

/** Things leave softly: the picture shrinks away, or is lifted into the pockets of who took it. */
export class LeavingViews {
  private list: Leaving[] = []

  constructor(private disposeView: (view: Object3D) => void) {}

  push(view: Object3D, to?: Entity): void {
    const { position, rotation } = view
    const { x: sx, y: sy, z: sz } = view.scale
    const place: Place = (x, y, z, yaw, size) => {
      position.set(x, y, z)
      rotation.y = yaw
      view.scale.set(Math.max(0.001, sx * size), Math.max(0.001, sy * size), Math.max(0.001, sz * size))
    }
    const over = () => {
      view.removeFromParent()
      this.disposeView(view)
    }
    this.list.push({ t: 0, x: position.x, y: position.y, z: position.z, yaw: rotation.y, to: to?.view, place, over })
  }

  /** The same for a picture that is no entity's view. */
  take(prop: Prop, to: Entity, over: () => void): void {
    const { size: own } = prop
    const place: Place = (x, y, z, yaw, size) => {
      prop.x = x
      prop.y = y
      prop.z = z
      prop.rotY = yaw
      prop.size = own * Math.max(0.001, size)
    }
    this.list.push({ t: 0, x: prop.x, y: prop.y, z: prop.z, yaw: prop.rotY, to: to.view, place, over })
  }

  advance(dt: number): void {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const l = this.list[i]!
      const { to } = l
      l.t += dt
      const k = Math.min(1, l.t / (to ? TAKE : SHRINK))
      if (to) {
        // up off the ground first, then in to the one who takes it (wherever they are by now)
        const way = k * k * (3 - 2 * k)
        const p = to.position
        const far = Math.hypot(p.x - l.x, p.z - l.z)
        const near = way * Math.max(0, 1 - BEFORE / Math.max(far, 1e-3))
        const y = l.y + (p.y + POCKET - l.y) * smooth(k * 1.25) + LIFT * 4 * k * (1 - k)
        l.place(l.x + (p.x - l.x) * near, y, l.z + (p.z - l.z) * near, l.yaw + way * 1.6, 1 - (1 - LEFT) * k * k)
      } else l.place(l.x, l.y, l.z, l.yaw, 1 - k * k)
      if (k < 1) continue
      l.over()
      this.list.splice(i, 1)
    }
  }

  dispose(): void {
    for (const l of this.list) l.over()
    this.list.length = 0
  }
}
