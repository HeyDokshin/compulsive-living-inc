/**
 * A character whose file changes with the graphics (`render.characters.light`) is not gone while the new one loads: its
 * old view stands where the new, still empty one does, and goes when that has a body. One whose file never comes keeps it.
 */
import type { Object3D } from 'three'
import type { SkinnedAnim } from '../models/skinnedTypes'
import type { Entity } from '../types'
import { disposeView } from './disposeView'

const animOf = (view: Object3D) => view.userData.skinned as SkinnedAnim | undefined

export class StandIns {
  private readonly old = new Map<Entity, Object3D>()

  /** This view of `e` is about to be made anew. Returns whether it stays meanwhile (then it is not the caller's to throw away). */
  keep(e: Entity, view: Object3D): boolean {
    // (an empty one is no use; who stood in for it goes on)
    if (!animOf(view) || !view.children.length) return false
    this.drop(e)
    this.old.set(e, view)
    return true
  }

  /** Once a frame, after the views were placed. */
  update(dt: number): void {
    for (const [e, old] of this.old) {
      const view = e.view
      // (or it is no such character any more)
      if (view && (view.children.length || !animOf(view))) {
        this.drop(e)
        continue
      }
      old.visible = !!view?.visible
      if (!view || !old.visible) continue
      old.position.copy(view.position)
      old.quaternion.copy(view.quaternion)
      old.scale.copy(view.scale)
      animOf(old)?.update(dt)
    }
  }

  drop(e: Entity): void {
    const old = this.old.get(e)
    if (!old) return
    this.old.delete(e)
    old.removeFromParent()
    disposeView(old)
  }

  clear(): void {
    for (const e of this.old.keys()) this.drop(e)
  }
}
