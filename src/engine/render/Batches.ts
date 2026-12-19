import {
  type BufferAttribute,
  InstancedBufferAttribute,
  InstancedMesh,
  MeshBasicMaterial,
  PlaneGeometry,
  type BufferGeometry,
  type Material,
  type Object3D,
  type Texture,
} from 'three'
import type { ModelLibrary } from '../models/ModelLibrary'
import type { ModelSpec } from '../types'
import { castByCopy, joinCopy } from './shadowCopy'
import { stylize } from './style'
import { disposeWeathered, weathered } from './surfaceWeather'

const START = 32
/** Numbers kept per instance to see whether it moved: x, y, z, turn, scale, extra, tilt x, tilt z. */
const SLOT = 8
const HERE = [0, 0, 0] as const
const NO_PART = { root: '', pivot: HERE }

/** An instanced mesh that grows, and uploads only when something in it really changed. */
class Instances {
  mesh: InstancedMesh
  private slots = new Float32Array(START * SLOT)
  private n = 0
  private dirty = false

  constructor(
    private parent: Object3D,
    private geometry: BufferGeometry,
    private material: Material,
    private setup: (mesh: InstancedMesh, capacity: number) => void,
  ) {
    this.mesh = this.create(START)
  }

  begin(): void {
    this.n = 0
  }

  /**
   * Put the next instance at (x, y, z), turned around y, scaled; `extra` = any per-instance number;
   * `tiltX`, `tiltZ` lean it (radians, around its own x and z, after the turn — a tree's crown swaying).
   */
  push(x: number, y: number, z: number, rotY: number, scale: number, extra = 0, tiltX = 0, tiltZ = 0): void {
    const i = this.n++
    if (i >= this.mesh.instanceMatrix.count) this.grow()
    const s = this.slots
    const o = i * SLOT
    if (
      s[o] === Math.fround(x) &&
      s[o + 1] === Math.fround(y) &&
      s[o + 2] === Math.fround(z) &&
      s[o + 3] === Math.fround(rotY) &&
      s[o + 4] === Math.fround(scale) &&
      s[o + 5] === Math.fround(extra) &&
      s[o + 6] === Math.fround(tiltX) &&
      s[o + 7] === Math.fround(tiltZ)
    )
      return
    s[o] = x
    s[o + 1] = y
    s[o + 2] = z
    s[o + 3] = rotY
    s[o + 4] = scale
    s[o + 5] = extra
    s[o + 6] = tiltX
    s[o + 7] = tiltZ
    this.dirty = true
    const m = this.mesh.instanceMatrix.array
    // turn (y) · tilt x · tilt z, scaled; column-major
    const c = Math.cos(rotY)
    const k = Math.sin(rotY)
    const ca = Math.cos(tiltX)
    const sa = Math.sin(tiltX)
    const cb = Math.cos(tiltZ)
    const sb = Math.sin(tiltZ)
    const p = i * 16
    m[p] = (c * cb + k * sa * sb) * scale
    m[p + 1] = ca * sb * scale
    m[p + 2] = (c * sa * sb - k * cb) * scale
    m[p + 4] = (k * sa * cb - c * sb) * scale
    m[p + 5] = ca * cb * scale
    m[p + 6] = (k * sb + c * sa * cb) * scale
    m[p + 8] = k * ca * scale
    m[p + 9] = -sa * scale
    m[p + 10] = c * ca * scale
    m[p + 12] = x
    m[p + 13] = y
    m[p + 14] = z
    m[p + 15] = 1
    const alpha = this.mesh.geometry.getAttribute('aAlpha')
    if (alpha) alpha.setX(i, extra)
  }

  end(): void {
    this.mesh.count = this.n
    this.mesh.visible = this.n > 0
    if (!this.dirty) return
    this.dirty = false
    this.mesh.instanceMatrix.needsUpdate = true
    const alpha = this.mesh.geometry.getAttribute('aAlpha')
    if (alpha) alpha.needsUpdate = true
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.dispose()
  }

  private create(capacity: number): InstancedMesh {
    const mesh = new InstancedMesh(this.geometry, this.material, capacity)
    mesh.instanceMatrix.array.fill(0)
    mesh.frustumCulled = false // the entity renderer only hands over what is in view
    this.setup(mesh, capacity)
    this.parent.add(mesh)
    return mesh
  }

  private grow(): void {
    const old = this.mesh
    const alpha = this.geometry.getAttribute('aAlpha') as BufferAttribute | undefined
    const capacity = old.instanceMatrix.count * 2
    this.mesh = this.create(capacity)
    ;(this.mesh.instanceMatrix.array as Float32Array).set(old.instanceMatrix.array as Float32Array)
    old.removeFromParent()
    old.dispose()
    const alphaNow = this.mesh.geometry.getAttribute('aAlpha') as BufferAttribute | undefined
    if (alpha && alphaNow) (alphaNow.array as Float32Array).set(alpha.array as Float32Array)
    // the next frame writes everything again
    this.slots = new Float32Array(capacity * SLOT).fill(NaN)
    this.dirty = true
  }
}

/** One instanced geometry of a model: a voxel model has one, a rig one per part. */
interface Piece {
  batch: Instances
  /** Optional coarse distance-LOD batch for high-poly canopies/bushes far from focus (E7). */
  lodBatch?: Instances
  scale: number
  /** Offset from the entity before turning. */
  x: number
  y: number
  z: number
  /** The top part it hangs from (itself for a top part): a tilt of that part moves it too, round that part's pivot. */
  root: string
  px: number
  py: number
  pz: number
}

/** A part of an instanced rig leaning (radians round its pivot, in the entity's own frame). */
export interface PartTilt {
  part: string
  x: number
  z: number
}

/** Entities whose model says `instanced`: one draw call per model and palette, however many there are. */
export class ModelBatches {
  private byKey = new Map<string, Instances>()
  /** What each model spec is made of (specs are replaced, not edited); pieces join as their models load. */
  private bySpec = new WeakMap<ModelSpec, Piece[]>()
  private baseMaterials = new Set<Material>()
  /** Geometries made here: rich things with their light copies (for the shadow). */
  private joined: BufferGeometry[] = []
  /** Bumps on clear: models that arrive late from before are dropped. */
  private epoch = 0

  constructor(
    private parent: Object3D,
    private library: ModelLibrary,
  ) {}

  begin(): void {
    for (const b of this.byKey.values()) b.begin()
  }

  place(spec: ModelSpec, x: number, y: number, z: number, rotY: number, tilt?: PartTilt, far = false): void {
    let pieces = this.bySpec.get(spec)
    if (!pieces) this.bySpec.set(spec, (pieces = this.load(spec)))
    if (!pieces.length) return
    const c = Math.cos(rotY)
    const s = Math.sin(rotY)
    for (const p of pieces) {
      const target = far && p.lodBatch ? p.lodBatch : p.batch
      if (!tilt || p.root !== tilt.part) {
        target.push(x + c * p.x + s * p.z, y + p.y, z - s * p.x + c * p.z, rotY, p.scale)
        continue
      }
      // leaned round the part's pivot: offset = pivot + tilt · (offset − pivot)
      const ca = Math.cos(tilt.x)
      const sa = Math.sin(tilt.x)
      const cb = Math.cos(tilt.z)
      const sb = Math.sin(tilt.z)
      const vx = p.x - p.px
      const vy = p.y - p.py
      const vz = p.z - p.pz
      const ox = p.px + cb * vx - sb * vy
      const oy = p.py + ca * sb * vx + ca * cb * vy - sa * vz
      const oz = p.pz + sa * sb * vx + sa * cb * vy + ca * vz
      target.push(x + c * ox + s * oz, y + oy, z - s * ox + c * oz, rotY, p.scale, 0, tilt.x, tilt.z)
    }
  }

  private load(spec: ModelSpec): Piece[] {
    const pieces: Piece[] = []
    const epoch = this.epoch
    const getBatch = (own: BufferGeometry, key: string, material: Material, light?: BufferGeometry): Instances => {
      let batch = this.byKey.get(key)
      if (!batch) {
        this.baseMaterials.add(material)
        const joined = light && joinCopy(own, light)
        if (joined) this.joined.push(joined)
        const geo = joined || own
        batch = new Instances(this.parent, geo, weathered(material), (mesh) => {
          mesh.castShadow = !geo.userData.map // a flat picture's shadow would be its square
          mesh.receiveShadow = true
          if (joined) castByCopy(mesh)
        })
        this.byKey.set(key, batch)
      }
      return batch
    }
    const add = (
      geo: BufferGeometry,
      scale: number,
      key: string,
      at: readonly [number, number, number],
      material: Material,
      part: { root: string; pivot: readonly [number, number, number] } = NO_PART,
      lod?: { geo: BufferGeometry; key: string },
    ) => {
      if (epoch !== this.epoch) return
      const batch = getBatch(geo, key, material, lod?.geo)
      const lodBatch = lod ? getBatch(lod.geo, lod.key, material) : undefined
      pieces.push({ batch, lodBatch, scale, x: at[0], y: at[1], z: at[2], root: part.root, px: part.pivot[0], py: part.pivot[1], pz: part.pivot[2] })
    }
    if (spec.shape === 'rig') this.library.rigGeometry(spec.ref!, spec, add)
    else
      this.library.voxelGeometry(
        spec.ref!,
        spec.palette,
        (geo, scale, key, material, lod) => add(geo, spec.scale ?? scale, key, HERE, material, NO_PART, lod),
        spec.pattern,
        spec.finish,
      )
    return pieces
  }

  end(): void {
    for (const b of this.byKey.values()) b.end()
  }

  /** Forget everything (models changed). */
  clear(): void {
    this.epoch++
    for (const b of this.byKey.values()) b.dispose()
    this.byKey.clear()
    for (const m of this.baseMaterials) disposeWeathered(m)
    this.baseMaterials.clear()
    for (const g of this.joined) g.dispose()
    this.joined.length = 0
    this.bySpec = new WeakMap()
  }

  dispose(): void {
    this.clear()
  }
}

/** Soft round shadows under characters and things, all in one draw call. */
export class BlobBatch {
  private instances: Instances
  private geometry: BufferGeometry
  private material: Material
  private texture: Texture

  constructor(parent: Object3D, texture: Texture) {
    this.texture = texture
    const material = new MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false })
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aAlpha;\nvarying float vAlpha;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAlpha = aAlpha;')
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vAlpha;')
        .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.a *= vAlpha;')
    }
    material.customProgramCacheKey = () => 'blob'
    this.material = stylize(material)
    this.geometry = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
    this.instances = new Instances(parent, this.geometry, this.material, (mesh, capacity) => {
      mesh.renderOrder = 1
      mesh.geometry.setAttribute('aAlpha', new InstancedBufferAttribute(new Float32Array(capacity), 1))
    })
  }

  begin(): void {
    this.instances.begin()
  }

  push(x: number, y: number, z: number, size: number, alpha: number): void {
    this.instances.push(x, y, z, 0, size, alpha)
  }

  end(): void {
    this.instances.end()
  }

  dispose(): void {
    this.instances.dispose()
    this.geometry.dispose()
    this.material.dispose()
    this.texture.dispose()
  }
}
