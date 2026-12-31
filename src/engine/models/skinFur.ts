/** The fur of skinned characters close up: their own skin drawn a few times more, each layer a little further out. */
import { InstancedBufferGeometry, SkinnedMesh, type BufferAttribute, type BufferGeometry, type Material, type Object3D } from 'three'

/** Blocks from the camera's focus: up to here a character has all its layers, from there on none. */
const NEAR = 4.5
const FAR = 8
/** Fewer layers than this look like stripes. */
const LEAST = 3
/** Shorter than this share of itself it is not drawn. */
const STUBBLE = 0.05

/** How long the fur is now, for everyone (set once a frame from the zoom). */
export interface FurNow {
  /** Layers close to the focus. */
  layers: number
  /** 0…1: it grows out as the camera comes closer, so it never pops in. */
  grown: number
}

/** How many layers there are at the zoom of `pixelsPerVoxel`, of `most` allowed; `from`, `full`: where fur starts and is all there. */
export function furAt(out: FurNow, pixelsPerVoxel: number, most: number, from: number, full: number): void {
  const t = Math.min(1, Math.max(0, (pixelsPerVoxel - from) / Math.max(0.01, full - from)))
  out.grown = t * t * (3 - 2 * t)
  // (a stubble nobody sees costs as much as fur)
  out.layers = most > 0 && out.grown > STUBBLE ? Math.max(LEAST, Math.round(most)) : 0
}

/** The share of its fur a character this far from the focus has. */
export function furShare(distance: number): number {
  const t = Math.min(1, Math.max(0, (distance - NEAR) / (FAR - NEAR)))
  return 1 - t * t * (3 - 2 * t)
}

/** The triangles fur grows on (`kindA.y`), on the skin's own vertices. Null: a character without any. */
export function furGeometry(skin: BufferGeometry): InstancedBufferGeometry | null {
  const kind = skin.getAttribute('kindA') as BufferAttribute | undefined
  const index = skin.getIndex()
  if (!kind || !index) return null
  const kept: number[] = []
  for (let i = 0; i < index.count; i += 3) {
    const [a, b, c] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)]
    if (kind.getY(a) + kind.getY(b) + kind.getY(c) > 0.5) kept.push(a, b, c)
  }
  if (!kept.length) return null
  const fur = new InstancedBufferGeometry()
  for (const name of Object.keys(skin.attributes)) fur.setAttribute(name, skin.getAttribute(name))
  fur.setIndex(kept)
  return fur
}

/** What a character's own fur material reads: how many layers there are and how long the hairs. */
export interface FurLayers {
  uLayers: { value: number }
  uGrown: { value: number }
}

export const furLayers = (): FurLayers => ({ uLayers: { value: 1 }, uGrown: { value: 0 } })

/** The fur over one character's body, following the same skeleton. `now` is everyone's, the distance its own. */
export class SkinFur {
  private distance = 0
  private readonly meshes: SkinnedMesh[] = []

  constructor(private readonly now: Readonly<FurNow>) {}

  add(body: SkinnedMesh, geometry: InstancedBufferGeometry, material: Material, layers: FurLayers): void {
    const mesh = new SkinnedMesh(geometry, material)
    mesh.bind(body.skeleton, body.bindMatrix)
    mesh.frustumCulled = false
    mesh.receiveShadow = true
    mesh.userData.furLayer = true
    mesh.onBeforeRender = () => {
      // (the geometry is the same for all who look so, and so is the count)
      geometry.instanceCount = this.now.layers
      layers.uLayers.value = Math.max(1, this.now.layers)
      layers.uGrown.value = this.now.grown * furShare(this.distance)
    }
    body.add(mesh)
    this.meshes.push(mesh)
    this.at(this.distance)
  }

  /** Once a frame: how far (blocks) it is from where the camera looks. */
  at(distance: number): void {
    this.distance = distance
    const shown = this.now.layers > 0 && distance < FAR
    for (const m of this.meshes) m.visible = shown
  }
}

export const furOf = (view: Object3D): SkinFur | undefined => view.userData.skinFur as SkinFur | undefined
