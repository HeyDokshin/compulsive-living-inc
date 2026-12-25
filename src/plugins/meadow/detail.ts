/**
 * Which of the meadow is drawn this frame. A region's plants are left out when the region is not in the picture
 * (asked of the game, which knows the rolled world and its horizon); those with a light copy are drawn as full models
 * beside where the camera looks and as the copies further off and from high above. Weeds, one mesh over the whole
 * island, are left out one by one.
 */
import type { PluginApi } from '@sdk'
import type { MeadowConfig } from './config'
import { packShown, regionIsFar } from './viewMath'

type Three = PluginApi['render']['three']
type InstancedMesh = InstanceType<Three['InstancedMesh']>
type Geometry = NonNullable<ConstructorParameters<Three['InstancedMesh']>[0]>
type InView = PluginApi['render']['inView']

/** A region's plants of one model; with a light copy, twice: the same places, one of the two drawn. */
interface Region {
  near: InstancedMesh
  far?: InstancedMesh
  /** The region on the ground (blocks). */
  x0: number
  z0: number
  x1: number
  z1: number
  isFar: boolean
}

/** A mesh of things all over the island: its places as they were made, and which of them are drawn now. */
interface Loose {
  mesh: InstancedMesh
  at: Float32Array
  tint: Float32Array
  shown: Uint8Array
  radius: number
}

export class Detail {
  private regions: Region[] = []
  private looseOnes: Loose[] = []

  /**
   * The plants of a region (`near`, in a square of `size` blocks from x0, z0) are shown by `show` from now on. With
   * `light`, returns their light copies: add the mesh to the scene.
   */
  add(T: Three, near: InstancedMesh, light: Geometry | undefined, x0: number, z0: number, size: number): InstancedMesh | undefined {
    near.frustumCulled = false
    let far: InstancedMesh | undefined
    if (light) {
      far = new T.InstancedMesh(light, near.material, near.count)
      // the places are shared
      far.instanceMatrix = near.instanceMatrix
      far.instanceColor = near.instanceColor
      far.boundingSphere = near.boundingSphere
      far.frustumCulled = false
      far.castShadow = near.castShadow
      far.receiveShadow = true
      far.visible = false
    }
    this.regions.push({ near, far, x0, z0, x1: x0 + size, z1: z0 + size, isFar: false })
    return far
  }

  /** Things anywhere on the island in one mesh (its places and tints set): those out of the picture are left out. */
  loose(mesh: InstancedMesh): void {
    mesh.frustumCulled = false
    if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere()
    this.looseOnes.push({
      mesh,
      at: (mesh.instanceMatrix.array as Float32Array).slice(0, mesh.count * 16),
      tint: (mesh.instanceColor!.array as Float32Array).slice(0, mesh.count * 3),
      shown: new Uint8Array(mesh.count).fill(1),
      radius: mesh.geometry.boundingSphere!.radius,
    })
  }

  /** Every frame: what is drawn (`on`: the meadow is shown at all). */
  show(on: boolean, pixelsPerBlock: number, x: number, z: number, c: MeadowConfig['detail'], inView: InView): void {
    const close = pixelsPerBlock >= c.pixels
    for (const d of this.regions) {
      const ball = d.near.boundingSphere
      const seen = on && d.near.count > 0 && (!ball || inView(ball.center.x, ball.center.y, ball.center.z, ball.radius))
      if (d.far) {
        d.isFar = !close || regionIsFar(x, z, d.x0, d.z0, d.x1, d.z1, c.distance, c.slack, d.isFar)
        // (the snow buries some: fewer of them)
        d.far.count = d.near.count
        d.far.visible = seen && d.isFar
      }
      d.near.visible = seen && !d.isFar
    }
    for (const l of this.looseOnes) {
      let changed = false
      for (let i = 0; i < l.shown.length; i++) {
        const o = i * 16
        const s = on && inView(l.at[o + 12]!, l.at[o + 13]!, l.at[o + 14]!, l.radius) ? 1 : 0
        if (l.shown[i] !== s) changed = true
        l.shown[i] = s
      }
      if (!changed) continue
      l.mesh.count = packShown(l.mesh.instanceMatrix.array as Float32Array, l.mesh.instanceColor!.array as Float32Array, l.at, l.tint, l.shown)
      l.mesh.instanceMatrix.needsUpdate = true
      l.mesh.instanceColor!.needsUpdate = true
    }
  }

  /** The meadow is hidden; `show` picks again at the next frame. */
  hide(): void {
    for (const d of this.regions) if (d.far) d.far.visible = false
  }

  /** The loose meshes are gone (they are made again). */
  clearLoose(): void {
    this.looseOnes.length = 0
  }

  clear(api: PluginApi): void {
    for (const { far } of this.regions) {
      if (!far) continue
      api.render.remove(far)
      far.dispose()
    }
    this.regions.length = 0
  }
}
