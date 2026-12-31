import type { SceneUniforms } from '../render/SceneUniforms'
import { Box3, BufferAttribute, Matrix4, SRGBColorSpace, Vector3, type BufferGeometry, type Material, type Texture } from 'three'
import type { Registry } from '../registry/Registry'
import { stylize } from '../render/style'
import { CROWN_CHANNELS, leafHue } from './crown'
import { CrownGrower } from './CrownGrower'
import type { ModelDef } from './defs'
import { GltfPack } from './GltfPack'
import type { Pictures } from './pictures'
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

/**
 * Still things from glTF files (`mesh` on a model): a file holds a whole pack, a node per thing, one
 * picture for all of them (tools/models/split_pack.py). The things of a file share one material (per brightness).
 */
export class MeshLibrary {
  private files = new Map<string, Promise<GltfPack>>()
  private loaded: GltfPack[] = []
  private epoch = 0
  private grower = new CrownGrower()

  constructor(
    private uniforms: SceneUniforms,
    private models: Registry<ModelDef>,
    private shown: Pictures,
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
      if (url && url !== pack.pictures.url) void pack.pictures.again(url)
    }
  }

  /** Where the pictures of a pack lie that has them apart. */
  private picturesUrl(id: string): string | undefined {
    const apart = this.models.get(id)?.pictures
    return apart && this.models.get(this.finest ? apart.fine : apart.small)?.url
  }

  /** Files are read again next time (content changed). */
  clear(): void {
    this.epoch++
    for (const f of this.loaded) {
      this.shown.drop(f.pictures)
      f.dispose()
    }
    this.loaded.length = 0
    this.files.clear()
  }

  dispose(): void {
    this.clear()
    this.grower.dispose()
  }

  async load(spec: NonNullable<ModelDef['mesh']>): Promise<MeshModel> {
    const pack = await this.file(spec.file)
    const { materials } = pack
    const epoch = this.epoch
    const [thing, far] = await Promise.all([pack.shape(spec.node), spec.lod ? pack.shape(spec.lod) : null])
    if (!thing) throw new Error(`no mesh "${spec.node}" in "${spec.file}"`)
    if (spec.lod && !far) throw new Error(`no mesh "${spec.lod}" in "${spec.file}"`)
    const { geometry, look: src, mean } = thing
    const ends = new Box3().setFromBufferAttribute(geometry.getAttribute('position') as BufferAttribute)
    const shaped = (g: BufferGeometry) => (spec.longer ? longer(g, ends.min.z, ends.max.z, spec.longer) : g)
    shaped(geometry)
    const box = new Box3().setFromBufferAttribute(geometry.getAttribute('position') as BufferAttribute)
    const size = box.getSize(new Vector3())
    const k = spec.size / Math.max(1e-6, size.x, size.y, size.z)
    const fit = new Matrix4().makeScale(k, k, k).multiply(new Matrix4().makeTranslation(-box.min.x, -box.min.y, -box.min.z))
    geometry.applyMatrix4(fit)
    const lod = far ? shaped(far.geometry).applyMatrix4(fit) : undefined
    const tree = spec.leaf || spec.bark
    const leafColor = tree ? await this.growCrown(geometry, lod, src.map, spec) : undefined
    if (epoch !== this.epoch) return this.load(spec) // (the file was freed while the crown grew: from the new one)
    const mask = src.roughnessMap
    if (spec.paint && !mask) throw new Error(`no mask of zones in "${spec.file}"`)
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
    return { geometry, lod, leafColor, size: [size.x * k, size.y * k, size.z * k], material, map: src.map, normalMap: src.normalMap, mask, mean }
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

  private file(id: string): Promise<GltfPack> {
    let p = this.files.get(id)
    if (!p) {
      const epoch = this.epoch
      p = (async (): Promise<GltfPack> => {
        const url = this.models.get(id)?.url
        if (!url) throw new Error(`no .glb file "${id}"`)
        const apart = this.picturesUrl(id)
        const pack = await GltfPack.read(id, url, apart)
        // (asked while there is something to ask: the picture is let go of once anything of the pack is drawn)
        if (this.models.all().some((m) => m.mesh?.file === id && m.mesh.leaf)) for (const look of pack.looks) this.coarse(look.map)
        if (epoch === this.epoch) {
          this.loaded.push(pack)
          this.shown.add(pack.pictures)
          // (another size was asked for while this one was on its way)
          const now = this.picturesUrl(id)
          if (now && now !== apart) void pack.pictures.again(now)
        } else {
          // the content was read again while this file was on its way: what it brought is nobody's to free later,
          // so it is freed now and the file is read as the new content has it
          pack.dispose()
          return this.file(id)
        }
        return pack
      })()
      this.files.set(id, p)
      // (one that could not be read is asked for anew by whoever wants it next)
      p.catch(() => this.files.delete(id))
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
