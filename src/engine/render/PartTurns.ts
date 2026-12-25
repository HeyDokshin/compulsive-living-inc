import type { Object3D } from 'three'
import type { Entity } from '../types'

interface Turn {
  x: number
  y: number
  z: number
}

/** Parts of things turned about their own points (a door on its hinge, a flag, the hands of a clock), by entity and part. */
export class PartTurns {
  private byEntity = new WeakMap<Entity, Map<string, Turn>>()

  /** Has it a part that was turned? It is drawn by itself then, not in one draw with its likes. */
  has(e: Entity): boolean {
    return this.byEntity.has(e)
  }

  /** Radians round the thing's own x, y and z; kept until changed. */
  set(e: Entity, part: string, x: number, y: number, z: number): void {
    let parts = this.byEntity.get(e)
    if (!parts) this.byEntity.set(e, (parts = new Map()))
    const t = parts.get(part)
    if (t) {
      t.x = x
      t.y = y
      t.z = z
    } else parts.set(part, { x, y, z })
  }

  forget(e: Entity): void {
    this.byEntity.delete(e)
  }

  /** Turn the parts of its view (made anew, it stands as it was drawn). */
  apply(e: Entity, view: Object3D): void {
    const parts = this.byEntity.get(e)
    if (!parts) return
    for (const [name, t] of parts) view.getObjectByName(name)?.rotation.set(t.x, t.y, t.z)
  }
}
