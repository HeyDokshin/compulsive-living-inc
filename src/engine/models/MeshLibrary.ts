import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Matrix4,
  MeshLambertMaterial,
  SRGBColorSpace,
  Vector3,
  type Material,
  type Mesh,
  type MeshStandardMaterial,
  type Object3D,
  type Texture,
} from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import type { Registry } from '../registry/Registry'
import { stylize } from '../render/style'
import type { ModelDef } from './defs'

/** A thing from a glTF file, in voxel units with its least corner at 0 (as voxel models are built). */
export interface MeshModel {
  geometry: BufferGeometry
  size: [number, number, number]
  material: Material
  /** Its picture, if it has one (else the colours are in the vertices). */
  map: Texture | null
}

/**
 * Still things from glTF files (`mesh` on a model): a file holds a whole pack, a node per thing, one
 * picture for all of them (tools/models/split_pack.py). The things of a file share one material.
 */
export class MeshLibrary {
  private files = new Map<string, Promise<{ scene: Object3D; materials: Map<unknown, Material> }>>()

  constructor(private models: Registry<ModelDef>) {}

  /** Files are read again next time (content changed). */
  clear(): void {
    this.files.clear()
  }

  async load(spec: NonNullable<ModelDef['mesh']>): Promise<MeshModel> {
    const { scene, materials } = await this.file(spec.file)
    const mesh = scene.getObjectByName(spec.node) as Mesh | undefined
    if (!mesh?.isMesh) throw new Error(`no mesh "${spec.node}" in "${spec.file}"`)
    const geometry = plainGeometry(mesh)
    const box = new Box3().setFromBufferAttribute(geometry.getAttribute('position') as BufferAttribute)
    const size = box.getSize(new Vector3())
    const k = spec.size / Math.max(1e-6, size.x, size.y, size.z)
    geometry.applyMatrix4(new Matrix4().makeScale(k, k, k).multiply(new Matrix4().makeTranslation(-box.min.x, -box.min.y, -box.min.z)))
    const src = mesh.material as MeshStandardMaterial
    let material = materials.get(src)
    if (!material) {
      if (src.map) src.map.colorSpace = SRGBColorSpace
      material = stylize(
        new MeshLambertMaterial({
          map: src.map,
          vertexColors: !!geometry.getAttribute('color'),
          flatShading: !geometry.getAttribute('normal'),
          side: DoubleSide,
        }),
      )
      materials.set(src, material)
    }
    return { geometry, size: [size.x * k, size.y * k, size.z * k], material, map: src.map }
  }

  private file(id: string) {
    let p = this.files.get(id)
    if (!p) {
      p = (async () => {
        const url = this.models.get(id)?.url
        if (!url) throw new Error(`no .glb file "${id}"`)
        const data = await (await fetch(url)).arrayBuffer()
        const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(data, '')
        scene.updateMatrixWorld(true)
        return { scene, materials: new Map<unknown, Material>() }
      })()
      this.files.set(id, p)
    }
    return p
  }
}

/** A copy with plain float attributes (files pack them into small integers), where its node puts it. */
function plainGeometry(mesh: Mesh): BufferGeometry {
  const out = new BufferGeometry()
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
