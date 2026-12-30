import type { SceneUniforms } from '../render/SceneUniforms'
import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  Matrix4,
  SRGBColorSpace,
  Vector3,
  type Material,
  type Mesh,
  type MeshStandardMaterial,
  type Object3D,
  type Texture,
} from 'three'
import type { Registry } from '../registry/Registry'
import { stylize } from '../render/style'
import { CROWN_CHANNELS, leafHue } from './crown'
import { CrownGrower } from './CrownGrower'
import type { ModelDef } from './defs'
import { readGltf, readMaterials } from './gltfFile'
import { picturesOf, readAgain, type PictureSet } from './pictures'
import { keepLeaves, leafMaterial } from './leafMaterial'
import { plainMaterial, type Drawn } from './plainMaterial'

const ANISOTROPY = 4

/** A thing from a glTF file, in voxel units with its least corner at 0 (as voxel models are built). */
export interface MeshModel extends Drawn {
  size: [number, number, number]
  material: Material
  /** The same thing, coarser, for far away (`mesh.lod`). */
  lod?: BufferGeometry
  /** The colour of its leaves in the picture (linear), if it is a tree. */
  leafColor?: [number, number, number]
  /** Which zone each point of it is in (`mesh.paint`), and how light each zone is in the picture (linear). */
  mask: Texture | null
  mean: [number, number, number]
}

/** A file of things, read. */
interface Pack {
  id: string
  scene: Object3D
  materials: Map<string, Material>
  pictures: PictureSet
}

/**
 * Still things from glTF files (`mesh` on a model): a file holds a whole pack, a node per thing, one
 * picture for all of them (tools/models/split_pack.py). The things of a file share one material (per brightness).
 */
export class MeshLibrary {
  private files = new Map<string, Promise<Pack>>()
  private loaded: Pack[] = []
  private epoch = 0
  private grower = new CrownGrower()

  constructor(
    private uniforms: SceneUniforms,
    private models: Registry<ModelDef>,
  ) {}

  private finest = true
  /** The bigger of the pictures a pack has (`pictures`). Those that are drawn are put into the same places. */
  get fine(): boolean {
    return this.finest
  }
  set fine(on: boolean) {
    if (on === this.finest) return
    this.finest = on
    for (const pack of this.loaded) {
      const url = this.picturesUrl(pack.id)
      if (url && url !== pack.pictures.url) void readAgain(pack.pictures, url)
    }
  }

  /** The graphics card has lost all it had. */
  readPicturesAgain(): void {
    for (const pack of this.loaded) void readAgain(pack.pictures)
  }

  /** Where the pictures of a pack lie that has them apart. */
  private picturesUrl(id: string): string | undefined {
    const apart = this.models.get(id)?.pictures
    return apart && this.models.get(this.finest ? apart.fine : apart.small)?.url
  }

  /** Files are read again next time (content changed). */
  clear(): void {
    this.epoch++
    for (const f of this.loaded) disposeGltfPack(f)
    this.loaded.length = 0
    this.files.clear()
  }

  dispose(): void {
    this.clear()
    this.grower.dispose()
  }

  async load(spec: NonNullable<ModelDef['mesh']>): Promise<MeshModel> {
    const { scene, materials } = await this.file(spec.file)
    const epoch = this.epoch
    const mesh = scene.getObjectByName(spec.node) as Mesh | undefined
    if (!mesh?.isMesh) throw new Error(`no mesh "${spec.node}" in "${spec.file}"`)
    const geometry = plainGeometry(mesh)
    const ends = new Box3().setFromBufferAttribute(geometry.getAttribute('position') as BufferAttribute)
    const shaped = (g: BufferGeometry) => (spec.longer ? longer(g, ends.min.z, ends.max.z, spec.longer) : g)
    shaped(geometry)
    const box = new Box3().setFromBufferAttribute(geometry.getAttribute('position') as BufferAttribute)
    const size = box.getSize(new Vector3())
    const k = spec.size / Math.max(1e-6, size.x, size.y, size.z)
    const fit = new Matrix4().makeScale(k, k, k).multiply(new Matrix4().makeTranslation(-box.min.x, -box.min.y, -box.min.z))
    geometry.applyMatrix4(fit)
    const far = spec.lod ? (scene.getObjectByName(spec.lod) as Mesh | undefined) : undefined
    if (spec.lod && !far?.isMesh) throw new Error(`no mesh "${spec.lod}" in "${spec.file}"`)
    const lod = far && shaped(plainGeometry(far)).applyMatrix4(fit)
    const src = mesh.material as MeshStandardMaterial
    const tree = spec.leaf || spec.bark
    const leafColor = tree ? await this.growCrown(geometry, lod, src.map, spec) : undefined
    if (epoch !== this.epoch) return this.load(spec) // (the file was freed while the crown grew: from the new one)
    const mask = src.roughnessMap
    if (spec.paint && !mask) throw new Error(`no mask of zones in "${spec.file}"`)
    const [a = 0, b = 0, c = 0] = (mesh.userData.mean as number[] | undefined) ?? []
    const key = `${src.uuid}|${spec.bright}|${tree ? 'tree' : ''}`
    let material = materials.get(key)
    if (!material) {
      if (src.map) src.map.colorSpace = SRGBColorSpace
      // seen from the side and from afar: the pictures stay crisp
      for (const t of [src.map, src.normalMap]) if (t) t.anisotropy = ANISOTROPY
      const plain = { map: src.map, normalMap: src.normalMap, geometry }
      material = tree ? leafMaterial(this.uniforms, plain, spec) : stylize(this.uniforms, plainMaterial(plain, spec.bright))
      materials.set(key, material)
    }
    return { geometry, lod, leafColor, size: [size.x * k, size.y * k, size.z * k], material, map: src.map, normalMap: src.normalMap, mask, mean: [a, b, c] }
  }

  /** Tell a tree's leaves from its bark (`crown.ts`), on it and on its light copy, and grow the single ones; the mean colour of the leaves. */
  private async growCrown(
    geometry: BufferGeometry,
    lod: BufferGeometry | undefined,
    map: Texture | null,
    spec: NonNullable<ModelDef['mesh']>,
  ): Promise<[number, number, number]> {
    const leaves = !!spec.leaf
    const of = (g: BufferGeometry, name: string) => g.getAttribute(name).array as Float32Array
    const count = geometry.getAttribute('position').count
    const leafy = new Float32Array(count)
    const mean: [number, number, number] = [0, 0, 0]
    const picture = leaves ? this.coarse(map) : null
    if (leaves && picture && geometry.hasAttribute('uv')) {
      const uv = of(geometry, 'uv')
      let sum = 0
      for (let i = 0; i < count; i++) {
        const o = pixelAt(picture, uv[i * 2]!, uv[i * 2 + 1]!)
        const [r, g, b] = [linear(picture.data[o]!), linear(picture.data[o + 1]!), linear(picture.data[o + 2]!)]
        const leaf = leafHue(r, g, b)
        leafy[i] = leaf
        sum += leaf
        mean[0] += r * leaf
        mean[1] += g * leaf
        mean[2] += b * leaf
      }
      for (let k = 0; k < 3; k++) mean[k]! /= Math.max(1e-6, sum)
    } else if (leaves) leafy.fill(1)
    const grown = await this.grower.grow({
      position: of(geometry, 'position'),
      normal: of(geometry, 'normal'),
      uv: geometry.hasAttribute('uv') ? of(geometry, 'uv') : undefined,
      index: geometry.index!.array as Uint16Array | Uint32Array,
      leafy,
      lod: lod && { position: of(lod, 'position'), normal: of(lod, 'normal') },
      leaves: leaves ? spec.leaves : undefined,
    })
    geometry.setAttribute('crown', new BufferAttribute(grown.crown, CROWN_CHANNELS, true))
    if (lod && grown.lod) lod.setAttribute('crown', new BufferAttribute(grown.lod, CROWN_CHANNELS, true))
    if (grown.leaves) keepLeaves(geometry, grown.leaves)
    return mean
  }

  private pictures = new WeakMap<Texture, ImageData | null>()
  /** A picture made small enough to ask for the colour of a place rather than of a brush stroke. */
  private coarse(map: Texture | null): ImageData | null {
    if (!map) return null
    let data = this.pictures.get(map)
    if (data === undefined && map.image) {
      const ctx = new OffscreenCanvas(COARSE, COARSE).getContext('2d')
      ctx?.drawImage(map.image as CanvasImageSource, 0, 0, COARSE, COARSE)
      data = ctx?.getImageData(0, 0, COARSE, COARSE) ?? null
      this.pictures.set(map, data)
    }
    return data ?? null
  }

  private file(id: string): Promise<Pack> {
    let p = this.files.get(id)
    if (!p) {
      const epoch = this.epoch
      p = (async (): Promise<Pack> => {
        const url = this.models.get(id)?.url
        if (!url) throw new Error(`no .glb file "${id}"`)
        const apart = this.picturesUrl(id)
        const [gltf, painted] = await Promise.all([readGltf(url), apart ? readMaterials(apart) : null])
        const { scene } = gltf
        scene.updateMatrixWorld(true)
        if (painted) scene.traverse((o) => void ((o as Mesh).isMesh && ((o as Mesh).material = painted.materials[0]!)))
        // (asked while there is something to ask: the picture is let go of once anything of the pack is drawn)
        if (this.models.all().some((m) => m.mesh?.file === id && m.mesh.leaf))
          scene.traverse((o) => void ((o as Mesh).isMesh && this.coarse(((o as Mesh).material as MeshStandardMaterial).map)))
        const pack: Pack = { id, scene, materials: new Map(), pictures: picturesOf(painted?.gltf ?? gltf, apart ?? url) }
        if (epoch === this.epoch) {
          this.loaded.push(pack)
          // (another size was asked for while this one was on its way)
          const now = this.picturesUrl(id)
          if (now && now !== apart) void readAgain(pack.pictures, now)
        } else {
          // the content was read again while this file was on its way: what it brought is nobody's to free later,
          // so it is freed now and the file is read as the new content has it
          disposeGltfPack(pack)
          return this.file(id)
        }
        return pack
      })()
      this.files.set(id, p)
    }
    return p
  }
}

/** A side of the picture a tree's leaves are told by (pixels). */
const COARSE = 512
const linear = (byte: number) => (byte / 255) ** 2.2
function pixelAt(p: ImageData, u: number, v: number): number {
  const x = Math.min(p.width - 1, Math.max(0, Math.floor((u - Math.floor(u)) * p.width)))
  const y = Math.min(p.height - 1, Math.max(0, Math.floor((v - Math.floor(v)) * p.height)))
  return (y * p.width + x) * 4
}

function disposeGltfPack(pack: Pack): void {
  for (const m of pack.materials.values()) m.dispose()
  pack.materials.clear()
  pack.scene.traverse((o) => {
    const m = o as Mesh
    if (!m.isMesh) return
    m.geometry.dispose()
    const mats = Array.isArray(m.material) ? m.material : [m.material]
    for (const mat of mats) {
      if (!mat) continue
      const std = mat as MeshStandardMaterial
      std.map?.dispose()
      std.normalMap?.dispose()
      std.roughnessMap?.dispose()
      mat.dispose()
    }
  })
}

/** Where a point at `z` of a thing lying from `z0` to `z1` goes when its middle part is drawn longer. */
export function longerAt(z: number, z0: number, z1: number, part: { from: number; to: number; by: number }): number {
  const a = z0 + (z1 - z0) * part.from
  const b = z0 + (z1 - z0) * part.to
  return z + (Math.min(b, Math.max(a, z)) - a) * (part.by - 1)
}

function longer(g: BufferGeometry, z0: number, z1: number, part: { from: number; to: number; by: number }): BufferGeometry {
  const at = g.getAttribute('position') as BufferAttribute
  for (let i = 0; i < at.count; i++) at.setZ(i, longerAt(at.getZ(i), z0, z1, part))
  return g
}

/** A copy with plain float attributes (files pack them into small integers), where its node puts it. */
function plainGeometry(mesh: Mesh): BufferGeometry {
  const out = new BufferGeometry()
  out.userData.shared = true
  for (const name of ['position', 'normal', 'uv', 'color']) {
    const a = mesh.geometry.getAttribute(name)
    if (!a) continue
    const n = name === 'uv' ? 2 : 3
    const data = new Float32Array(a.count * n)
    for (let i = 0; i < a.count; i++) for (let c = 0; c < n; c++) data[i * n + c] = a.getComponent(i, c)
    out.setAttribute(name, new BufferAttribute(data, n))
  }
  if (mesh.geometry.index) out.setIndex(Array.from(mesh.geometry.index.array))
  else out.setIndex(Array.from({ length: out.getAttribute('position').count }, (_, i) => i))
  out.applyMatrix4(mesh.matrixWorld)
  return out
}
