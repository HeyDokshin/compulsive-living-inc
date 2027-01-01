/**
 * Characters who are objects of a room and no entities (who keeps the shop, a mentor at the tool): one list of them, stepped
 * by the EntityRenderer, so that each gets every frame what an entity's character gets, whoever put it there. With nobody
 * placed it costs a look at an empty list; whoever has left is in it no more.
 */
import type { Object3D, Scene } from 'three'
import type { ModelLibrary } from '../models/ModelLibrary'
import type { SkinnedAnim } from '../models/skinnedTypes'
import { disposeView } from './disposeView'

/** The soft round shadow under one (as the `blobShadow` of an entity). */
export interface RoundShade {
  radius: number
  opacity: number
}

interface Placed {
  readonly who: Object3D
  readonly shade: RoundShade
  /** The same one from another file (other graphics), on its way: `who` stands as it was till it has come. */
  next: Object3D | null
}

/** What the EntityRenderer does for each character it draws. */
export type EachFrame = (who: Object3D, shade: RoundShade, index: number) => void

export class PlacedCharacters {
  private readonly all: Placed[] = []

  constructor(
    private readonly scene: Scene,
    private readonly library: Pick<ModelLibrary, 'skinned'>,
  ) {}

  /** `who` stands in a room from now on. Returns how to take it away for good, freed. */
  add(who: Object3D, shade: RoundShade): () => void {
    const placed: Placed = { who, shade, next: null }
    this.all.push(placed)
    return () => {
      const at = this.all.indexOf(placed)
      if (at < 0) return
      this.all.splice(at, 1)
      this.forget(placed)
      who.removeFromParent()
      disposeView(who)
    }
  }

  /** Once a frame: whoever's other file has come goes over to it, and each that is shown has its frame. */
  update(each: EachFrame): void {
    for (let i = 0; i < this.all.length; i++) {
      const p = this.all[i]!
      if (p.next?.children.length) {
        this.bare(p.who)
        this.library.skinned.adopt(p.next, p.who)
        p.next = null
      }
      if (this.shown(p.who)) each(p.who, p.shade, i)
    }
  }

  /** The files changed. `same`: only the graphics did, so one may be seen as it was till the other file comes. */
  renew(same: boolean): void {
    for (const p of this.all) {
      const again = p.who.userData.again as (() => Object3D) | undefined
      if (!again) continue
      this.forget(p)
      p.next = again()
      // (an empty one is no use, and what it waits for is the old file)
      if (!same || !p.who.children.length) this.bare(p.who)
    }
  }

  clear(): void {
    for (const p of this.all) {
      this.forget(p)
      disposeView(p.who)
    }
    this.all.length = 0
  }

  private bare(who: Object3D): void {
    disposeView(who)
    who.clear()
  }

  private forget(p: Placed): void {
    if (p.next) disposeView(p.next)
    p.next = null
  }

  /** In the scene, with nothing it stands in hidden. */
  private shown(who: Object3D): boolean {
    let o = who
    while (o.visible && o.parent) o = o.parent
    return o.visible && o === this.scene
  }
}

export const animOf = (view: Object3D): SkinnedAnim | undefined => view.userData.skinned as SkinnedAnim | undefined
