import type { World } from 'miniplex'
import type { Object3D } from 'three'
import type { Entity } from '../types'
import { disposeView } from './disposeView'

/**
 * Characters that are being drawn anew (another quality has other files): the view they had stands in for them till
 * the new one has come, so nobody vanishes for the time of a load.
 */
export class StandIns {
  private readonly list: Array<{ of: Entity; view: Object3D }> = []

  constructor(private readonly world: Pick<World<Entity>, 'has'>) {}

  keep(of: Entity, view: Object3D): void {
    this.list.push({ of, view })
  }

  /** Once a frame, after everyone was placed. */
  advance(): void {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const { of, view } = this.list[i]!
      const now = of.view
      if (!this.world.has(of) || (now && now.children.length > 0)) {
        this.drop(i)
        continue
      }
      view.visible = !!now?.visible
      if (!now) continue
      view.position.copy(now.position)
      view.rotation.copy(now.rotation)
      view.scale.copy(now.scale)
    }
  }

  clear(): void {
    for (let i = this.list.length - 1; i >= 0; i--) this.drop(i)
  }

  private drop(i: number): void {
    const { view } = this.list.splice(i, 1)[0]!
    view.removeFromParent()
    disposeView(view)
  }
}
