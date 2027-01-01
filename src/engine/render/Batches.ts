import type { SceneUniforms } from './SceneUniforms'
import { BufferAttribute, BufferGeometry, InstancedBufferAttribute, MeshBasicMaterial, PlaneGeometry, type Material, type Object3D, type Texture } from 'three'
import { cutAbove, type CapPoint } from '../models/cutMesh'
import type { FootSpot } from '../models/footPlacement'
import { CARD_CORNERS } from '../models/leafCards'
import type { ModelLibrary } from '../models/ModelLibrary'
import { leafCards, leafShadow } from '../models/leafMaterial'
import { treeLooks } from '../models/treeLooks'
import type { ModelSpec } from '../types'
import { castAs } from './depthKinds'
import { Shown } from './shownIn'
import { widthAt } from './EntityOffsets'
import { Instances } from './Instances'
import { HIDES_FROM } from './Sightline'
import { transitionMaterial } from './lodTransition'
import { stylize } from './style'
import { crownLean, WIND_DIR } from './wind'
import { disposeWeathered, weathered } from './surfaceWeather'
import { growBall, type Ball } from './viewBounds'

/** What hangs on a crown swings this long after it (s), so far (radians a voxel). */
const SWING_LAG = 0.35
const SWING = 0.5
const HERE = [0, 0, 0] as const
const NO_PART = { root: '', pivot: HERE }

/** Glass of things in batches is drawn after the water and other see-through things. */
const PANES = 2
/** The single leaves come before all else that is solid: the crown and the ground they hide are not worked out under them. */
const LEAVES_FIRST = -4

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

/** A look that shows only what stands over this height of the thing (blocks): a tree felled over its stump. */
export interface SawnSpec extends ModelSpec {
  above: number
}

/** What a shape that only casts a shadow is said to be made of: its depth is drawn by another (depthKinds.ts). */
const BARE = new MeshBasicMaterial()

/** What a sawn end has at its points: how far from its middle (voxels), and the mark by which its shader knows it (models/leafShader.ts). */
const CAP: CapPoint = (name, dx, dz) => (name === 'uv' ? [dx, dz] : name === 'crown' ? [0, 0, 255, 0] : null)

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
  /** Trees drawn some other way (treeLooks.ts), and what each material is then. */
  private trees = treeLooks.now
  private treeMaterials = new Map<Material, Material>()
  private sawn = new Map<string, BufferGeometry>()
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
    if (this.trees !== treeLooks.now) this.clear()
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

  /** The meshes a thing of this look is drawn by. */
  meshesOf(spec: ModelSpec): Object3D[] {
    return this.prepare(spec).map((p) => p.batch.mesh)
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

  /** What a thing's material is out on the island. */
  private outdoors(material: Material): Material {
    let tree = this.treeMaterials.get(material)
    if (tree) return tree
    tree = this.trees?.of(material)
    if (!tree) return weathered(this.uniforms, material)
    this.treeMaterials.set(material, tree)
    return tree
  }

  private masked(original: Material, window = false): Material {
    const made = window ? this.windowMaterials : this.transitionMaterials
    let mat = made.get(original)
    if (!mat) made.set(original, (mat = this.trees?.open(original, window) ?? transitionMaterial(original, window)))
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

  private saw(whole: BufferGeometry, key: string, height: number): BufferGeometry {
    let geo = this.sawn.get(key)
    if (geo) return geo
    const attributes = Object.fromEntries(
      Object.entries(whole.attributes).map(([name, a]) => [name, { array: a.array as Float32Array | Uint8Array, size: a.itemSize }]),
    )
    const cut = cutAbove({ index: whole.index!.array, attributes }, height, CAP)
    geo = new BufferGeometry()
    for (const [name, { array, size }] of Object.entries(cut.attributes)) geo.setAttribute(name, new BufferAttribute(array, size, array instanceof Uint8Array))
    geo.setIndex(new BufferAttribute(cut.index, 1))
    // (measured with the whole of it: no smaller than it is)
    geo.boundingBox = whole.boundingBox
    geo.boundingSphere = whole.boundingSphere
    this.sawn.set(key, geo)
    return geo
  }

  private load(spec: ModelSpec): Piece[] {
    const pieces: Piece[] = []
    const { above = 0 } = spec as Partial<SawnSpec>
    const epoch = this.epoch
    const getBatch = (geo: BufferGeometry, key: string, material: Material, shade = false): Instances => {
      let batch = this.byKey.get(key)
      if (!batch) {
        // (a bare shape has no way it faces: were it made ready with the thing's own material, all of that would be drawn by facets)
        const bare = shade && !geo.hasAttribute('normal')
        if (!bare) this.baseMaterials.add(material)
        batch = new Instances(this.parent, geo, bare ? BARE : this.outdoors(material), (mesh) => {
          mesh.receiveShadow = true
          // (panes over what stands behind them: many copies are one draw, so they can't be sorted among other things)
          if (material.transparent) mesh.renderOrder = PANES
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
      /** What casts its shadow, if not the piece itself (null: another piece does it for this one). */
      caster?: { geo: BufferGeometry; key: string } | null,
    ) => {
      if (epoch !== this.epoch) return
      // (the crown is all over the cut: its leaves are those of the whole tree)
      const cards = this.cardsOf(material, geo, key)
      if (above > 0) {
        const height = (above - at[1]) / scale
        const sawn = (g: BufferGeometry, k: string) => ({ geo: this.saw(g, `${k}|over${height.toFixed(3)}`, height), key: `${k}|over${height.toFixed(3)}` })
        ;({ geo, key } = sawn(geo, key))
        lod &&= sawn(lod.geo, lod.key)
      }
      const batch = getBatch(geo, key, material)
      const lodBatch = lod ? getBatch(lod.geo, lod.key, material) : undefined
      const flat = !!geo.userData.map // a flat picture's shadow would be its square
      const cast = caster ?? lod ?? { geo, key }
      const shade = flat || caster === null ? undefined : getBatch(cast.geo, `${cast.key}|shade`, material, true)
      if (!geo.boundingSphere) geo.computeBoundingSphere()
      const { center, radius } = geo.boundingSphere!
      this.balls.set(spec, growBall(this.balls.get(spec) ?? null, center, radius, at[0], at[1], at[2], scale))
      pieces.push({
        batch,
        lodBatch,
        shade,
        fades: !flat && !material.transparent,
        cards,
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
        (geo, scale, key, material, lod, caster) => add(geo, spec.scale ?? scale, key, HERE, material, NO_PART, lod, caster),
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
      batch = new Instances(this.parent, cards.geometry, this.outdoors(cards.material), (mesh, capacity) => {
        mesh.receiveShadow = true
        mesh.renderOrder = LEAVES_FIRST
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
    for (const m of this.treeMaterials.values()) m.dispose()
    this.treeMaterials.clear()
    this.trees = treeLooks.now
    for (const g of this.sawn.values()) g.dispose()
    this.sawn.clear()
    this.bySpec = new WeakMap()
    this.balls = new WeakMap()
  }

  dispose(): void {
    this.clear()
  }
}

/** The soft shade of a foot: how much longer than its sole (it shows round the shoe and fades out to its edge), and its width as a share of that. */
const FOOT_LONG = 3
const FOOT_WIDE = 0.75
/** Off the ground by so much (blocks): the two do not flicker through each other. */
const OVER = 0.025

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
        .replace('#include <begin_vertex>', `#include <begin_vertex>\nvAlpha = abs(aAlpha);\nif (aAlpha < 0.0) transformed.x *= ${FOOT_WIDE.toFixed(2)};`)
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vAlpha;')
        .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.a *= vAlpha;')
    }
    material.customProgramCacheKey = () => 'blob'
    this.material = stylize(uniforms, material)
    this.geometry = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
    this.instances = new Instances(parent, this.geometry, this.material, (mesh, capacity) => {
      mesh.renderOrder = 1
      mesh.userData.everywhere = true
      mesh.geometry.setAttribute('aAlpha', new InstancedBufferAttribute(new Float32Array(capacity), 1))
    })
  }

  begin(): void {
    this.instances.begin()
  }

  push(x: number, y: number, z: number, size: number, alpha: number): void {
    this.instances.push(x, y, z, 0, size, alpha)
  }

  /** Under a foot, along it on its slope, `up` over it where the foot sinks in (in the same draw call: told from the round ones by its sign, see the shader). */
  foot(spot: FootSpot, alpha: number, up = 0): void {
    this.instances.push(spot.x, spot.y + up + OVER, spot.z, spot.yaw, spot.length * FOOT_LONG, -alpha, -spot.pitch)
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
