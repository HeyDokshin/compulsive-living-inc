import { BufferAttribute, BufferGeometry, type Material, type Matrix4, type MeshStandardMaterial, type Object3D } from 'three'
import type { GLTFParser } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { readGltf } from './gltfFile'
import { PictureSet } from './pictures'

/** So long a file stays open for the next thing out of it (ms): an island asks for them all at once. */
const OPEN = 4000

type Primitives = Parameters<GLTFParser['loadGeometries']>[0]

/** One thing of a pack: a copy of its shape, and what it is painted with. */
export interface PackShape {
  geometry: BufferGeometry
  look: MeshStandardMaterial
  /** How light each zone of its mask is in the picture (linear), if the file says so. */
  mean: [number, number, number]
}

/**
 * A file with many things (`mesh` on a model): its pictures, and the shapes one by one as they are asked for. The file
 * is closed again after a while: a forest is three quarters of a million points, and an island grows a third of its kinds.
 */
export class GltfPack {
  /** What the game draws its things with, by look. */
  readonly materials = new Map<string, Material>()
  private closing: ReturnType<typeof setTimeout> | undefined

  private constructor(
    readonly id: string,
    private readonly url: string,
    /** Where each thing stands; `userData.shape`: which of the file's meshes it is. */
    private readonly scene: Object3D,
    /** The file's own materials, in its order. */
    readonly looks: readonly MeshStandardMaterial[],
    readonly pictures: PictureSet,
    private open: Promise<GLTFParser> | null,
  ) {
    this.closeLater()
  }

  /** `apart`: the file its pictures lie in, if not in this one. */
  static async read(id: string, url: string, apart?: string): Promise<GltfPack> {
    const [{ scene, parser }, painted] = await Promise.all([readGltf(url, 'frame'), apart ? readGltf(apart, 'frame') : null])
    scene.updateMatrixWorld(true)
    const from = painted?.parser ?? parser
    const looks = (await from.getDependencies('material')) as MeshStandardMaterial[]
    return new GltfPack(id, url, scene, looks, await PictureSet.of(from, apart ?? url), Promise.resolve(parser))
  }

  /** The thing of this name; null: the file has none. */
  async shape(name: string): Promise<PackShape | null> {
    const node = this.scene.getObjectByName(name)
    const shape = node?.userData.shape as number | undefined
    if (!node || shape === undefined) return null
    if (!this.open) {
      this.open = readGltf(this.url, 'frame').then((gltf) => gltf.parser)
      this.open.catch(() => (this.open = null))
    }
    this.closeLater()
    const parser = await this.open
    const { primitives } = (parser.json as { meshes: Array<{ primitives: Primitives & Array<{ material?: number }> }> }).meshes[shape]!
    if (primitives.length !== 1) throw new Error(`"${name}" in "${this.id}" is of ${primitives.length} pieces, not one`)
    const [read] = (await parser.loadGeometries(primitives)) as BufferGeometry[]
    const [a = 0, b = 0, c = 0] = (node.userData.mean as number[] | undefined) ?? []
    return { geometry: plainGeometry(read!, node.matrixWorld), look: this.looks[primitives[0]!.material ?? 0]!, mean: [a, b, c] }
  }

  private closeLater(): void {
    clearTimeout(this.closing)
    this.closing = setTimeout(() => (this.open = null), OPEN)
  }

  dispose(): void {
    clearTimeout(this.closing)
    this.open = null
    for (const m of [...this.materials.values(), ...this.looks]) m.dispose()
    this.materials.clear()
    this.pictures.dispose()
  }
}

/** A copy with plain float attributes (files pack them into small integers), where its node puts it. */
function plainGeometry(geometry: BufferGeometry, place: Matrix4): BufferGeometry {
  const out = new BufferGeometry()
  out.userData.shared = true
  for (const name of ['position', 'normal', 'uv', 'color']) {
    const a = geometry.getAttribute(name)
    if (!a) continue
    const n = name === 'uv' ? 2 : 3
    const data = new Float32Array(a.count * n)
    for (let i = 0; i < a.count; i++) for (let c = 0; c < n; c++) data[i * n + c] = a.getComponent(i, c)
    out.setAttribute(name, new BufferAttribute(data, n))
  }
  if (geometry.index) out.setIndex(Array.from(geometry.index.array))
  else out.setIndex(Array.from({ length: out.getAttribute('position').count }, (_, i) => i))
  out.applyMatrix4(place)
  return out
}
