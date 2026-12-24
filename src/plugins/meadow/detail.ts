/** Plants as full models beside where the camera looks, and as their light copies further off and from high above. */
import type { PluginApi } from '@sdk'
import type { MeadowConfig } from './config'
import { regionIsFar } from './viewMath'

type Three = PluginApi['render']['three']
type InstancedMesh = InstanceType<Three['InstancedMesh']>
type Geometry = NonNullable<ConstructorParameters<Three['InstancedMesh']>[0]>

/** A region's plants of one model, twice: the same places, one of the two drawn. */
interface Pair {
  near: InstancedMesh
  far: InstancedMesh
  /** The region on the ground (blocks). */
  x0: number
  z0: number
  x1: number
  z1: number
  isFar: boolean
}

export class Detail {
  private pairs: Pair[] = []

  /** The light copies of a region's plants (`near`, in a square of `size` blocks from x0, z0): add the mesh to the scene. */
  add(T: Three, near: InstancedMesh, light: Geometry, x0: number, z0: number, size: number): InstancedMesh {
    const far = new T.InstancedMesh(light, near.material, near.count)
    // the places are shared
    far.instanceMatrix = near.instanceMatrix
    far.instanceColor = near.instanceColor
    far.boundingSphere = near.boundingSphere
    far.castShadow = near.castShadow
    far.receiveShadow = true
    far.visible = false
    this.pairs.push({ near, far, x0, z0, x1: x0 + size, z1: z0 + size, isFar: false })
    return far
  }

  /** Every frame: which of the two is drawn (`on`: the meadow is shown at all). */
  show(on: boolean, pixelsPerBlock: number, x: number, z: number, c: MeadowConfig['detail']): void {
    const close = pixelsPerBlock >= c.pixels
    for (const d of this.pairs) {
      d.isFar = !close || regionIsFar(x, z, d.x0, d.z0, d.x1, d.z1, c.distance, c.slack, d.isFar)
      // (the snow buries some: fewer of them)
      d.far.count = d.near.count
      d.near.visible = on && !d.isFar && d.near.count > 0
      d.far.visible = on && d.isFar && d.near.count > 0
    }
  }

  /** The meadow is hidden; `show` picks again at the next frame. */
  hide(): void {
    for (const d of this.pairs) d.far.visible = false
  }

  clear(): void {
    for (const d of this.pairs) {
      d.far.removeFromParent()
      d.far.dispose()
    }
    this.pairs.length = 0
  }
}
