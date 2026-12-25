import { Vector3, type InstancedMesh, type Mesh, type Object3D } from 'three'
import { Shown } from './shownIn'

/** Can a ball at (x, y, z) with radius r show up in the picture (`ViewCull.inView`)? */
type InView = (x: number, y: number, z: number, r: number) => boolean

/** Which drawings a ball belongs in (`Shown`), by its own measure and what hides it. */
type ShownIn = (x: number, y: number, z: number, r: number) => number

/**
 * Objects whose parts are drawn only when in the picture — as the rolled world shows them. three's own check takes
 * the world for flat: near the horizon it drops what is seen and keeps what is not. The parts are looked up every
 * frame, so what is put into such an object later is covered as well. Hidden by layers, not `visible`: whether a
 * part is shown at all stays its owner's to say. An object taken out of the scene is forgotten (its parts stay
 * unchecked by three, so they are drawn).
 *
 * What nothing measures is always drawn: copies placed by matrices with no ball round them all, and a part whose owner has
 * switched three's check off (`frustumCulled = false`: a line or a patch whose points are rewritten in world units).
 */
export class ViewCulled {
  private readonly roots = new Set<Object3D>()
  private readonly at = new Vector3()
  private inView: InView = () => true
  private shownIn: ShownIn | null = null
  /** Parts three's check was switched off for here, not by their owner. */
  private readonly ours = new WeakSet<Object3D>()

  /** From now on; the returned function ends it. */
  add(root: Object3D): () => void {
    this.roots.add(root)
    return () => void this.roots.delete(root)
  }

  /** Every frame. */
  cull(inView: InView, shownIn: ShownIn | null = null): void {
    this.inView = inView
    this.shownIn = shownIn
    for (const root of this.roots) {
      if (!root.parent) this.roots.delete(root)
      else if (root.visible) root.traverseVisible(this.each)
    }
  }

  private readonly each = (o: Object3D): void => {
    const drawn = o as Mesh & { isSprite?: boolean; isLine?: boolean; isPoints?: boolean }
    if (!drawn.isMesh && !drawn.isSprite && !drawn.isLine && !drawn.isPoints) return
    if (o.frustumCulled) this.ours.add(o)
    o.frustumCulled = false
    const copies = o as InstancedMesh
    if ((copies.isInstancedMesh && !copies.boundingSphere) || !this.ours.has(o)) return
    const m = o.matrixWorld.elements
    const scale = Math.max(Math.hypot(m[0]!, m[1]!, m[2]!), Math.hypot(m[4]!, m[5]!, m[6]!), Math.hypot(m[8]!, m[9]!, m[10]!))
    const geometry = drawn.isSprite ? undefined : drawn.geometry
    if (geometry && !geometry.boundingSphere) geometry.computeBoundingSphere()
    const ball = copies.isInstancedMesh ? copies.boundingSphere : geometry?.boundingSphere
    const at = ball ? this.at.copy(ball.center).applyMatrix4(o.matrixWorld) : this.at.setFromMatrixPosition(o.matrixWorld)
    const r = (ball ? ball.radius : 1) * scale
    o.layers.mask = !this.inView(at.x, at.y, at.z, r) ? Shown.Nowhere : this.shownIn ? this.shownIn(at.x, at.y, at.z, r) : Shown.Both
  }
}
