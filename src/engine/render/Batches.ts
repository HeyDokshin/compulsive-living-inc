import type { SceneUniforms } from './SceneUniforms'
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
import { CARD_CORNERS } from '../models/leafCards'
import type { ModelLibrary } from '../models/ModelLibrary'
import { leafCards, leafShadow } from '../models/leafMaterial'
import type { ModelSpec } from '../types'
import { castAs } from './depthKinds'
import { Shown } from './shownIn'
import { widthAt } from './EntityOffsets'
import { HIDES_FROM } from './Sightline'
import { transitionMaterial } from './lodTransition'
import { stylize } from './style'
import { crownLean, WIND_DIR } from './wind'
import { disposeWeathered, weathered } from './surfaceWeather'
import { growBall, type Ball } from './viewBounds'

const START = 32
/** Numbers kept per instance to see whether it moved: x, y, z, turn, scale, extra, tilt x, tilt z, height, leaves out. */
const SLOT = 10
/** What hangs on a crown swings this long after it (s), so far (radians a voxel). */
const SWING_LAG = 0.35
const SWING = 0.5
const HERE = [0, 0, 0] as const
const NO_PART = { root: '', pivot: HERE }

/** An instanced mesh that grows, and uploads only when something in it really changed. */
class Instances {
  mesh: InstancedMesh
  private slots = new Float32Array(START * SLOT)
  private n = 0
  private dirty = false
  private maskDirty = false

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
   * `tiltX`, `tiltZ` lean it (radians, around its own x and z, after the turn — a tree's crown swaying);
   * `tall`: this share of its own height, as much wider (it lands and squashes); `out`: how many of its leaves are out.
   */
  push(x: number, y: number, z: number, rotY: number, scale: number, extra = 0, tiltX = 0, tiltZ = 0, tall = 1, out = 0): void {
    const i = this.n++
    if (i >= this.mesh.instanceMatrix.count) this.grow()
    const s = this.slots
    const o = i * SLOT
    // Only the mask changes while a still tree fades. Never upload its matrix for that.
    if (this.mesh.instanceColor && (s[o + 5] !== Math.fround(extra) || s[o + 9] !== Math.fround(out))) {
      this.mesh.instanceColor.setXY(i, Math.abs(extra), extra < 0 ? 1 : out)
      this.maskDirty = true
      s[o + 5] = extra
      s[o + 9] = out
    }
    if (
      s[o] === Math.fround(x) &&
      s[o + 1] === Math.fround(y) &&
      s[o + 2] === Math.fround(z) &&
      s[o + 3] === Math.fround(rotY) &&
      s[o + 4] === Math.fround(scale) &&
      s[o + 5] === Math.fround(extra) &&
      s[o + 6] === Math.fround(tiltX) &&
      s[o + 7] === Math.fround(tiltZ) &&
      s[o + 8] === Math.fround(tall)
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
    s[o + 8] = tall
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
    const high = scale * tall
    const wide = tall === 1 ? scale : scale * widthAt(tall)
    m[p] = (c * cb + k * sa * sb) * wide
    m[p + 1] = ca * sb * wide
    m[p + 2] = (c * sa * sb - k * cb) * wide
    m[p + 4] = (k * sa * cb - c * sb) * high
    m[p + 5] = ca * cb * high
    m[p + 6] = (k * sb + c * sa * cb) * high
    m[p + 8] = k * ca * wide
    m[p + 9] = -sa * wide
    m[p + 10] = c * ca * wide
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
    if (this.maskDirty && this.mesh.instanceColor) {
      this.mesh.instanceColor.needsUpdate = true
      this.maskDirty = false
    }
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
    if (old.instanceColor && this.mesh.instanceColor) this.mesh.instanceColor.array.set(old.instanceColor.array)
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
  /** Drawn into the shadow maps alone, by the coarse copy where there is one: on the ground nobody can tell (none for a flat picture). */
  shade?: Instances
  /** The two copies may fade into each other. */
  fades: boolean
  /** Single leaves over a crown, close up (models/leafCards.ts). */
  cards?: Instances
  scale: number
  /** Offset from the entity before turning. */
  x: number
  y: number
  z: number
  /** The top part it hangs from (itself for a top part): a tilt of that part moves it too, round that part's pivot. */
  root: string
  /** It hangs on another part (a fruit on a crown). */
  hangs: boolean
  px: number
  py: number
  pz: number
}

/** A part of an instanced rig leaning (radians round its pivot, in the entity's own frame). */
export interface PartTilt {
  /** Null: the whole of it, round its foot. */
  part: string | null
  x: number
  z: number
}

/** A picture of a thing that is on the island no more (or not yet): it is in no save and nobody meets it. Write its fields to move it. */
export interface Prop {
  readonly model: ModelSpec
  x: number
  y: number
  z: number
  rotY: number
  /** Leaning over its foot (radians round its own x and z), its size (1: its own), and this share of its height. */
  readonly lean: { readonly part: null; x: number; z: number }
  size: number
  tall: number
}

/** Entities whose model says `instanced`: one draw call per model and palette, however many there are. */
export class ModelBatches {
  private byKey = new Map<string, Instances>()
  /** What each model spec is made of (specs are replaced, not edited); pieces join as their models load. */
  private bySpec = new WeakMap<ModelSpec, Piece[]>()
  private transitions = new Map<Instances, Instances>()
  /** Draws of what stands before who is followed, with holes in it. */
  private thinned = new Map<Instances, Instances>()
  private sizes = new WeakMap<readonly Piece[], { pieces: number; wide: number; high: number }>()
  private transitionMaterials = new Map<Material, Material>()
  private windowMaterials = new Map<Material, Material>()
  private baseMaterials = new Set<Material>()
  /** The ball round each spec's pieces as they stand unturned; grows as they load. */
  private balls = new WeakMap<ModelSpec, Ball>()
  /** What part of a crown's single leaves is drawn (0…1). */
  leafShare = 1
  /** Things change to their far copies through a fade. */
  fading = false
  /** Bumps on clear: models that arrive late from before are dropped. */
  private epoch = 0

  constructor(
    private uniforms: SceneUniforms,
    private parent: Object3D,
    private library: ModelLibrary,
  ) {}

  begin(): void {
    for (const b of this.byKey.values()) b.begin()
    for (const b of this.transitions.values()) b.begin()
    for (const b of this.thinned.values()) b.begin()
  }

  /** What a thing of this look is made of: its pieces join as they load. Asked for before it is seen, it has nothing to wait for then. */
  prepare(spec: ModelSpec): readonly Piece[] {
    let pieces = this.bySpec.get(spec)
    if (!pieces) this.bySpec.set(spec, (pieces = this.load(spec)))
    return pieces
  }

  /** How wide (from its middle) and how high a thing of this look is; null while its model loads. */
  size(spec: ModelSpec): { readonly wide: number; readonly high: number } | null {
    const pieces = this.prepare(spec)
    if (!pieces.length) return null
    const known = this.sizes.get(pieces)
    if (known?.pieces === pieces.length) return known
    const size = { pieces: pieces.length, wide: 0, high: 0 }
    for (const p of pieces) {
      const geo = p.batch.mesh.geometry
      if (!geo.boundingBox) geo.computeBoundingBox()
      const b = geo.boundingBox!
      const side = Math.max(Math.abs(b.min.x), b.max.x, Math.abs(b.min.z), b.max.z)
      size.wide = Math.max(size.wide, side * p.scale + Math.hypot(p.x, p.z))
      size.high = Math.max(size.high, p.y + b.max.y * p.scale)
    }
    this.sizes.set(pieces, size)
    return size
  }

  private thinner(source: Instances): Instances {
    let batch = this.thinned.get(source)
    if (batch) return batch
    batch = new Instances(this.parent, source.mesh.geometry, this.masked(source.mesh.material as Material, true), (mesh, capacity) => {
      mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3)
      mesh.receiveShadow = true
      // (its shadow is drawn apart and stays whole: only the picture has holes)
    })
    this.thinned.set(source, batch)
    return batch
  }

  private masked(original: Material, window = false): Material {
    const made = window ? this.windowMaterials : this.transitionMaterials
    let mat = made.get(original)
    if (!mat) made.set(original, (mat = transitionMaterial(original, window)))
    return mat
  }

  // Separate temporary draws keep the persistent batches free of shader masks.
  private transition(source: Instances): Instances {
    const cached = this.transitions.get(source)
    if (cached) return cached
    const mat = this.masked(source.mesh.material as Material)
    const batch = new Instances(this.parent, source.mesh.geometry, mat, (mesh, capacity) => {
      mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3)
      mesh.receiveShadow = true
    })
    this.transitions.set(source, batch)
    return batch
  }

  /** The ball round the model in its own frame (null while it loads). */
  ballOf(spec: ModelSpec): Ball | null {
    return this.balls.get(spec) ?? null
  }

  /**
   * `seen`: it is in the picture; `casts`: its shadow is wanted. `tall`: this share of its own height, `by` times its
   * size; `thin`: how much of it goes, so one can be seen behind it (0…1); `leaves`: how many of the single leaves of a
   * crown are out (0…1: they are for one near enough).
   */
  place(
    spec: ModelSpec,
    x: number,
    y: number,
    z: number,
    rotY: number,
    tilt?: PartTilt,
    far = false,
    blend = Number(far),
    seen = true,
    casts = true,
    tall = 1,
    thin = 0,
    by = 1,
    leaves = 0,
  ): void {
    const pieces = this.prepare(spec)
    if (!pieces.length) return
    const c = Math.cos(rotY)
    const s = Math.sin(rotY)
    const wind = leaves > 0 ? this.uniforms.style : undefined
    for (const p of pieces) {
      const scale = p.scale * by
      let ox = p.x,
        oy = p.y,
        oz = p.z,
        tx = 0,
        tz = 0
      const all = tilt?.part === null
      if (tilt && (all || p.root === tilt.part)) {
        tx = tilt.x
        tz = tilt.z
        // leaned round the part's pivot: offset = pivot + tilt · (offset − pivot)
        const ca = Math.cos(tilt.x)
        const sa = Math.sin(tilt.x)
        const cb = Math.cos(tilt.z)
        const sb = Math.sin(tilt.z)
        const qx = all ? 0 : p.px
        const qy = all ? 0 : p.py
        const qz = all ? 0 : p.pz
        const vx = p.x - qx
        const vy = p.y - qy
        const vz = p.z - qz
        ox = qx + cb * vx - sb * vy
        oy = qy + ca * sb * vx + ca * cb * vy - sa * vz
        oz = qz + sa * sb * vx + sa * cb * vy + ca * vz
      }
      if (tall !== 1 || by !== 1) {
        const wide = widthAt(tall) * by
        ox *= wide
        oy *= tall * by
        oz *= wide
      }
      let wx = x + c * ox + s * oz
      const wy = y + oy
      let wz = z - s * ox + c * oz
      if (wind && p.hangs) {
        // what hangs on a crown goes with it in the wind, and swings a little behind it
        const up = p.y / p.scale
        const gust = wind.uGust.value
        const lean = crownLean(x, z, up, wind.uTime.value, gust, wind.uWind.value)
        const swing = (crownLean(x, z, up, wind.uTime.value - SWING_LAG, gust, wind.uWind.value) - lean) * SWING
        wx += WIND_DIR[0] * lean * scale
        wz += WIND_DIR[1] * lean * scale
        tx -= (s * WIND_DIR[0] + c * WIND_DIR[1]) * swing
        tz += (c * WIND_DIR[0] - s * WIND_DIR[1]) * swing
      }
      if (casts) p.shade?.push(wx, wy, wz, rotY, scale, 0, tx, tz, tall)
      if (!seen) continue
      // (its leaves know themselves which of them are in the way: the rest stay where they are)
      if (leaves > 0) p.cards?.push(wx, wy, wz, rotY, scale, thin, tx, tz, tall, leaves)
      if (thin > 0 && !(p.batch.mesh.material as Material).transparent) {
        this.thinner(far && p.lodBatch ? p.lodBatch : p.batch).push(wx, wy, wz, rotY, scale, thin, tx, tz, tall)
      } else if (blend > 0 && blend < 1 && p.lodBatch && p.fades) {
        this.transition(p.batch).push(wx, wy, wz, rotY, scale, blend, tx, tz, tall)
        this.transition(p.lodBatch).push(wx, wy, wz, rotY, scale, -blend, tx, tz, tall)
      } else {
        const target = far && p.lodBatch ? p.lodBatch : p.batch
        target.push(wx, wy, wz, rotY, scale, 0, tx, tz, tall)
      }
    }
  }

  private load(spec: ModelSpec): Piece[] {
    const pieces: Piece[] = []
    const epoch = this.epoch
    const getBatch = (geo: BufferGeometry, key: string, material: Material, shade = false): Instances => {
      let batch = this.byKey.get(key)
      if (!batch) {
        this.baseMaterials.add(material)
        batch = new Instances(this.parent, geo, weathered(this.uniforms, material), (mesh) => {
          mesh.receiveShadow = true
          if (!shade) return
          mesh.castShadow = true
          mesh.layers.mask = Shown.Shadow
          const thinned = leafShadow(material) // a thinned crown's shadow is thinned too
          if (thinned) mesh.customDepthMaterial = thinned
          else castAs(mesh, 'instanced')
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
      part: { root: string; pivot: readonly [number, number, number]; hangs?: boolean } = NO_PART,
      lod?: { geo: BufferGeometry; key: string },
    ) => {
      if (epoch !== this.epoch) return
      const batch = getBatch(geo, key, material)
      const lodBatch = lod ? getBatch(lod.geo, lod.key, material) : undefined
      const flat = !!geo.userData.map // a flat picture's shadow would be its square
      const shade = flat ? undefined : getBatch(lod?.geo ?? geo, `${lod?.key ?? key}|shade`, material, true)
      if (!geo.boundingSphere) geo.computeBoundingSphere()
      const { center, radius } = geo.boundingSphere!
      this.balls.set(spec, growBall(this.balls.get(spec) ?? null, center, radius, at[0], at[1], at[2], scale))
      pieces.push({
        batch,
        lodBatch,
        shade,
        fades: !flat && !material.transparent,
        cards: this.cardsOf(material, geo, key),
        scale,
        x: at[0],
        y: at[1],
        z: at[2],
        root: part.root,
        hangs: part.hangs === true,
        px: part.pivot[0],
        py: part.pivot[1],
        pz: part.pivot[2],
      })
      // The looks it will have for a moment (open round someone, on its way to its far copy) are made with it: made when
      // first wanted, their programs would be compiled in the middle of a frame.
      if (!geo.boundingBox) geo.computeBoundingBox()
      if (!material.transparent && at[1] + geo.boundingBox!.max.y * scale >= HIDES_FROM) this.thinner(batch)
      if (this.fading && lodBatch && !flat && !material.transparent) this.transition(batch)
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

  /** The leaves that stand out of a crown: they take its shadows and cast none of their own. */
  private cardsOf(material: Material, geo: BufferGeometry, key: string): Instances | undefined {
    const cards = leafCards(material, geo)
    if (!cards) return undefined
    const name = `${key}|leaves`
    let batch = this.byKey.get(name)
    if (!batch) {
      this.baseMaterials.add(cards.material)
      batch = new Instances(this.parent, cards.geometry, weathered(this.uniforms, cards.material), (mesh, capacity) => {
        mesh.receiveShadow = true
        mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3)
        mesh.onBeforeRender = () => cards.geometry.setDrawRange(0, Math.round((cards.geometry.index!.count / CARD_CORNERS) * this.leafShare) * CARD_CORNERS)
      })
      this.byKey.set(name, batch)
    }
    return batch
  }

  end(): void {
    for (const b of this.byKey.values()) b.end()
    for (const b of this.transitions.values()) b.end()
    for (const b of this.thinned.values()) b.end()
  }

  /** Forget everything (models changed). */
  clear(): void {
    this.epoch++
    for (const b of this.byKey.values()) b.dispose()
    this.byKey.clear()
    for (const b of this.transitions.values()) b.dispose()
    this.transitions.clear()
    for (const b of this.thinned.values()) b.dispose()
    this.thinned.clear()
    for (const m of this.transitionMaterials.values()) m.dispose()
    this.transitionMaterials.clear()
    for (const m of this.windowMaterials.values()) m.dispose()
    this.windowMaterials.clear()
    for (const m of this.baseMaterials) disposeWeathered(m)
    this.baseMaterials.clear()
    this.bySpec = new WeakMap()
    this.balls = new WeakMap()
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

  constructor(uniforms: SceneUniforms, parent: Object3D, texture: Texture) {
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
    this.material = stylize(uniforms, material)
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
