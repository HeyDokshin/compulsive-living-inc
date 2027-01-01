/**
 * A character whose file changes with the graphics (`render.characters.light`) is not gone while the new one loads: its
 * old view stands where the new, still empty one does, does as that is told, and goes when that has a body. One whose file
 * never comes keeps it.
 */
import type { Object3D } from 'three'
import type { SkinnedAnim } from '../models/skinnedTypes'
import type { Entity } from '../types'
import { disposeView } from './disposeView'

const animOf = (view: Object3D) => view.userData.skinned as SkinnedAnim | undefined

/** One old view, and the new one it stands in for (null: not made yet). */
interface StandIn {
  readonly old: Object3D
  view: Object3D | null
}

export class StandIns {
  private readonly all = new Map<Entity, StandIn>()

  /** `live`: a frame of this body of `e` standing where its view was put (the EntityRenderer's, as of any other). */
  constructor(private readonly live: (e: Entity, body: Object3D, dt: number) => void) {}

  /** This view of `e` is about to be made anew. Returns whether it stays meanwhile (then it is not the caller's to throw away). */
  keep(e: Entity, view: Object3D): boolean {
    // (an empty one is no use; who stood in for it goes on)
    if (!animOf(view) || !view.children.length) return false
    this.drop(e)
    this.all.set(e, { old: view, view: null })
    return true
  }

  /** Once a frame, after the views were placed. */
  update(dt: number): void {
    for (const [e, one] of this.all) {
      const { old } = one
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
      // (told nothing yet in the frame it is made in)
      const told = one.view === view ? animOf(view) : undefined
      if (told) animOf(old)?.mimic(told)
      one.view = view
      this.live(e, old, dt)
    }
  }

  drop(e: Entity): void {
    const old = this.all.get(e)?.old
    if (!old) return
    this.all.delete(e)
    old.removeFromParent()
    disposeView(old)
  }

  clear(): void {
    for (const e of this.all.keys()) this.drop(e)
  }
}
