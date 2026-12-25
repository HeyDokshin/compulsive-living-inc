import type { SceneUniforms } from './SceneUniforms'
import { FinishMaterials } from '../models/finishMaterial'
import {
  BoxGeometry,
  CanvasTexture,
  AlwaysStencilFunc,
  GreaterDepth,
  type InstancedMesh,
  KeepStencilOp,
  Mesh,
  NotEqualStencilFunc,
  ReplaceStencilOp,
  type Material,
  MeshBasicMaterial,
  MeshLambertMaterial,
  SRGBColorSpace,
  type Object3D,
  type Scene,
  SkinnedMesh,
} from 'three'
import { setFurBudget } from './furLod'
import { ghostOpacity } from './ghost'
import type { Entities } from '../ecs/Entities'
import type { ModelLibrary } from '../models/ModelLibrary'
import { isSkinned, type SkinnedAnim } from '../models/SkinnedLibrary'
import type { Entity, ModelSpec, TickContext } from '../types'
import type { VoxelWorld } from '../world/VoxelWorld'
import { BlobBatch, ModelBatches, type PartTilt, type Prop } from './Batches'
import { EntityMotion } from './EntityMotion'
import { EntityOffsets, widthAt } from './EntityOffsets'
import { lodFurShells, TREE_LOD_DISTANCE } from './lod'
import { advanceLod, type LodState } from './lodTransition'
import type { LampList } from './lamps'
import type { LitZones } from './litZones'
import { LeavingViews } from './LeavingViews'
import { Sightline } from './Sightline'
import { stylize } from './style'
import { FootSurfaces } from './FootGround'

/**
 * `model` component → three.js `view`, interpolated between simulation ticks.
 * Things outside the picture are hidden; `instanced` models and soft blob shadows are drawn in batches.
 * Also draws optional silhouettes (visible through terrain).
 */
export class EntityRenderer {
  readonly footSurfaces = new FootSurfaces()
  private farMeshes = new WeakMap<Entity, LodState>()
  /** Where each thing is drawn between two ticks. */
  readonly motion = new EntityMotion()
  /** Parts leaning this frame (a shaken tree's crown), batched or not. */
  private tilts = new WeakMap<Entity, PartTilt>()
  /** Things drawn away from where they are (a fruit on its way down). */
  private offsets = new EntityOffsets()
  private boxGeometries = new Map<string, BoxGeometry>()
  private boxFinishes = new FinishMaterials()
  private boxMaterials = new Map<string, MeshLambertMaterial>()
  private silhouetteMaterials = new Map<string, MeshBasicMaterial>()
  private silhouetted = new WeakSet<Mesh>()
  /** Stencil-writing clones of entity materials, so silhouettes ignore the entity's own parts. */
  private stencilWriters = new WeakMap<Material, Material>()
  private stencilWriterList: Material[] = []
  private models: ReturnType<typeof modelQuery>
  private placed: ReturnType<typeof placedQuery>
  private walkers: ReturnType<typeof walkerQuery>
  private blobs: BlobBatch
  private batches: ModelBatches
  private unsubRemoved: () => void

  constructor(
    private uniforms: SceneUniforms,
    private scene: Scene,
    private entities: Entities,
    private library: ModelLibrary,
    /** The world being drawn (the ground under blob shadows). */
    public world: VoxelWorld,
  ) {
    this.models = modelQuery(entities)
    this.placed = placedQuery(entities)
    this.walkers = walkerQuery(entities)
    this.blobs = new BlobBatch(uniforms, scene, makeBlobTexture())
    this.batches = new ModelBatches(uniforms, scene, library)
    // things leave softly: the view shrinks away instead of vanishing
    this.unsubRemoved = entities.world.onEntityRemoved.subscribe((e) => {
      this.farMeshes.delete(e)
      this.offsets.forget(e)
      const v = e.view
      if (!v) return
      if (!v.parent || !v.visible) {
        v.removeFromParent()
        disposeView(v)
        return
      }
      this.leaving.push(v, this.leavingTo.get(e))
    })
  }

  /** Start of each tick: remember transforms so rendering can interpolate. */
  snapshot(): void {
    this.offsets.tickBegins()
    for (const e of this.placed) this.motion.remember(e, e.transform)
  }

  /** End of each tick. */
  ticked(): void {
    this.offsets.tickEnds()
  }

  /**
   * Start of each frame: whoever walks stands where they are drawn in it, so whatever goes by them — the
   * camera, a bubble over a head, a light in a hand — is not a frame behind.
   */
  pose(ctx: TickContext): void {
    this.motion.turnTime = this.turnTime
    this.motion.begin(ctx.alpha, ctx.tick, ctx.dt)
    this.posing = true
    for (const e of this.walkers) {
      const t = e.transform
      if (!this.visibleAt(t.x, t.z)) continue
      const m = this.motion
      m.place(e, t)
      e.view.position.set(m.x, m.y + this.lift(m.x, m.z), m.z)
      e.view.rotation.y = m.yaw
    }
  }

  readonly posed = new Set<(dt: number) => void>()
  private frame = 0
  /** `pose` began this frame already. */
  private posing = false
  /** Entities whose view appeared once (a rebuilt view of the same entity doesn't pop in again). */
  private seen = new WeakSet<Entity>()
  /** Nobody's things, drawn in the batches while they last. */
  readonly props = new Set<Prop>()
  /** Views growing in: view → seconds since it appeared. */
  private arriving = new Map<Object3D, number>()
  private leaving = new LeavingViews(disposeView)
  /** Who takes a thing that goes (`leaveTo`). */
  private leavingTo = new WeakMap<Entity, Entity>()
  private born: Object3D[] = []
  /** Is an entity at (x, z) drawn? (inside a room only that room's things are) */
  visibleAt: (x: number, z: number) => boolean = () => true
  /** Can a ball show up in the picture? (set by the Renderer from the camera) */
  inView: (x: number, y: number, z: number, r: number) => boolean = () => true
  /** How far the drawn ground is above the blocks at (x, z) (snow): things stand on it. */
  lift: (x: number, z: number) => number = () => 0
  /** Where lamps on models tell they shine, and how brightly they do now (0…1; set by the Renderer). */
  lamps: LampList | null = null
  lampGlow = 0
  /** Houses with a light of their own: their lamps follow their windows. */
  lit: LitZones | null = null
  /** Camera focus XZ used for tree/bush LOD and character fur-shell distance LOD. */
  focusX = 0
  /** Characters show through what hides them (not while the camera films a scene). */
  ghosts = true
  /** Is the picture blended in linear light (see `ghostOpacity`)? */
  linearGhosts = false
  /** From the camera to who it follows: crowns thin out where they stand in it (aimed by the Renderer). */
  readonly sight = new Sightline()
  /** Seconds a character takes to turn. */
  turnTime = 0
  /** Seconds to crossfade compatible opaque copies. */
  lodTransition = 0
  /** Light copies of rich things are drawn from this far off (blocks). */
  lodDistance = TREE_LOD_DISTANCE
  focusZ = 0

  render(ctx: TickContext): void {
    this.frame++
    const a = ctx.alpha
    if (!this.posing) this.pose(ctx)
    this.posing = false
    const motion = this.motion
    const off = this.offsets
    for (const m of this.silhouetteMaterials.values()) {
      m.visible = this.ghosts
      m.opacity = ghostOpacity(m.userData.opacity as number, this.linearGhosts)
    }
    const maxFur = this.library.currentFurShells
    this.batches.begin()
    this.blobs.begin()
    for (const e of this.models) {
      const spec = e.model
      const batched =
        spec.instanced === true && spec.shape !== 'box' && spec.ref !== undefined && !(spec.shape === 'voxel' && this.library.needsDepthSort(spec.ref))
      if (!e.view && !batched) {
        const view = this.create(spec)
        this.scene.add(view)
        this.entities.world.addComponent(e, 'view', view)
        if (!this.seen.has(e)) {
          this.seen.add(e)
          // (what falls in from somewhere was there already: it doesn't grow)
          if (!this.offsets.has(e)) this.born.push(view)
        }
      }
      const t = e.transform
      if (!t) continue
      const view = e.view
      if (!this.visibleAt(t.x, t.z)) {
        if (view) view.visible = false
        continue
      }
      motion.place(e, t)
      const { x, z, y: yBase, yaw: rotY } = motion
      const b = e.blocker
      const r = b ? Math.max(DEFAULT_RADIUS, ((b.w ?? 1) + (b.d ?? 1)) / 2 + (b.h ?? 3)) : DEFAULT_RADIUS
      // Coarse frustum check before snow-lift lookup; +8 margin safely covers raised snow height.
      if (!this.inView(x, yBase, z, r + 8)) {
        if (view) {
          view.position.set(x, yBase, z)
          view.visible = false
        }
        continue
      }
      const y = yBase + this.lift(x, z)
      const visible = this.inView(x, y, z, r)
      const away = off.read(e, a)
      if (view) {
        if (away) {
          view.position.set(x + off.x, y + off.y, z + off.z)
          view.rotation.z = off.roll
          const wide = widthAt(off.tall)
          view.scale.set(wide, off.tall, wide)
          view.userData.away = true
        } else {
          view.position.set(x, y, z)
          if (view.userData.away) {
            view.userData.away = false
            view.rotation.z = 0
            view.scale.setScalar(1)
          }
        }
        view.rotation.y = rotY
        view.visible = visible
        // (what is in the picture is decided here, on the rolled world; three's own check is of the flat one. Parts attach later.)
        if (visible && (view.userData.cullNodes === undefined || (this.frame + (e.uid ?? 0)) % 15 === 0)) {
          const nodes = countNodes(view)
          if (view.userData.cullNodes !== nodes) {
            view.userData.cullNodes = nodes
            view.traverse(neverCulled)
          }
        }
      }
      if (!visible) continue
      if (this.lampGlow > 0.01 && this.lamps && spec.shape === 'voxel' && spec.ref) {
        const c = Math.cos(rotY)
        const s = Math.sin(rotY)
        const glow = this.lampGlow * (this.lit?.of(e) ?? 1)
        if (glow > 0.01)
          for (const l of this.library.lampsOf(spec.ref))
            this.lamps.add(x + c * l.x + s * l.z, y + l.y, z - s * l.x + c * l.z, l.r, l.g, l.b, l.intensity * glow, l.reach)
      }
      const anim = view?.userData.skinned as SkinnedAnim | undefined
      anim?.update(ctx.dt, e.biped && !away && e.biped.action?.name !== 'climb' ? this.footSurfaces.height : undefined)
      const dist = Math.hypot(x - this.focusX, z - this.focusZ)
      const tilt = this.tilts.get(e)
      if (batched) {
        const previous = this.farMeshes.get(e)
        const state = advanceLod(previous, dist, this.lodDistance, this.frame, ctx.dt, this.lodTransition)
        if (!previous) this.farMeshes.set(e, state)
        const size = this.sight.share > 0 && dist < SIGHT ? this.batches.size(spec) : null
        const thin = size ? this.sight.thin(e, x, y, z, size.wide, size.high) : 0
        if (away) this.batches.place(spec, x + off.x, y + off.y, z + off.z, rotY, tilt, state.far, state.blend, off.tall, thin)
        else this.batches.place(spec, x, y, z, rotY, tilt, state.far, state.blend, 1, thin)
      } else if (view && tilt) view.getObjectByName(tilt.part ?? '')?.rotation.set(tilt.x, 0, tilt.z)
      // Distance LOD for character fur shells (close = full shells, mid = 2, far = 0)
      if (view && view.userData.rig) {
        let shells = view.userData.furShells as InstancedMesh[] | undefined
        if (!shells) {
          shells = []
          view.traverse((o) => {
            if (o.userData.fur) shells!.push(o as InstancedMesh)
          })
          view.userData.furShells = shells
        }
        const want = lodFurShells(maxFur, dist)
        for (const m of shells) setFurBudget(m, want)
      }
      // Parts may attach later (held items, clothes); only traverse when descendant count or silhouette style changes.
      if (view && e.silhouette && (view.userData.silNodes === undefined || (this.frame + (e.uid ?? 0)) % 15 === 0)) {
        const nodes = countNodes(view)
        if (view.userData.silNodes !== nodes || view.userData.silColor !== e.silhouette.color || view.userData.silOpacity !== e.silhouette.opacity) {
          this.applySilhouette(view, e.silhouette)
          view.userData.silNodes = countNodes(view)
          view.userData.silColor = e.silhouette.color
          view.userData.silOpacity = e.silhouette.opacity
        }
      }
      if (e.blobShadow) this.blob(e.blobShadow, x, y, z)
    }
    for (const p of this.props) this.batches.place(p.model, p.x, p.y, p.z, p.rotY, p.lean, false, 0, p.tall, 0, p.size)
    this.batches.end()
    this.blobs.end()
    // new things grow in — one by one; a whole island appearing at once (a session starts) is just there
    if (this.born.length && this.born.length <= 6) for (const v of this.born) this.arriving.set(v, 0)
    this.born.length = 0
    this.animate(ctx.dt)
    for (const fn of this.posed) fn(ctx.dt)
  }

  /** Grow-in and shrink-out of views (eased; no allocations per frame beyond the lists). */
  private animate(dt: number): void {
    const GROW = 0.32
    for (const [view, t] of this.arriving) {
      const k = Math.min(1, (t + dt) / GROW)
      // ease out with a little overshoot
      const s = 1 + 2.2 * Math.pow(k - 1, 3) + 1.2 * Math.pow(k - 1, 2)
      view.scale.setScalar(Math.max(0.001, s))
      if (k >= 1) {
        view.scale.setScalar(1)
        this.arriving.delete(view)
      } else this.arriving.set(view, t + dt)
    }
    this.leaving.advance(dt)
  }

  /**
   * Lean a part of an entity's model (radians round x and z of the part's pivot, in the entity's own
   * frame) — drawn so until changed; `part` null stands it straight again. Works on instanced models
   * too, so a shaken tree sways where it stands instead of being rebuilt.
   */
  tilt(e: Entity, part: string | null, x = 0, z = 0): void {
    const was = this.tilts.get(e)
    if (part === null) {
      if (was) e.view?.getObjectByName(was.part ?? '')?.rotation.set(0, 0, 0)
      this.tilts.delete(e)
      return
    }
    if (was && was.part === part) {
      was.x = x
      was.z = z
    } else this.tilts.set(e, { part, x, z })
  }

  /**
   * Draw an entity away from where it is (blocks; `roll`: turned over, radians — not for instanced
   * models; `tall`: stretched to this share of its height, its bulk kept) until changed; `x` null puts
   * it back. Its shadow stays on the ground below its place. Set from a tick it is mixed between ticks.
   */
  offset(e: Entity, x: number | null, y = 0, z = 0, roll = 0, tall = 1): void {
    this.offsets.set(e, x, y, z, roll, tall)
  }

  /** When this thing goes, it is drawn into someone's hands instead of shrinking where it lay. */
  leaveTo(e: Entity, to: Entity): void {
    this.leavingTo.set(e, to)
  }

  /** A picture of a thing goes into someone's hands. */
  handTo(prop: Prop, to: Entity): void {
    if (this.props.has(prop)) this.leaving.take(prop, to, () => this.props.delete(prop))
  }

  /** Recreate one entity's view (its `model` changed, e.g. new clothes). */
  refresh(e: Entity): void {
    if (!e.view) return
    this.arriving.delete(e.view)
    e.view.removeFromParent()
    disposeView(e.view)
    this.entities.world.removeComponent(e, 'view')
  }

  /** Recreate every view (models or rigs changed). */
  rebuildAll(): void {
    this.farMeshes = new WeakMap()
    for (const e of [...this.entities.world.with('view')]) {
      e.view.removeFromParent()
      disposeView(e.view)
      this.entities.world.removeComponent(e, 'view')
    }
    this.batches.clear()
  }

  create(spec: ModelSpec): Object3D {
    if (spec.shape === 'voxel' && spec.ref) return this.library.createVoxel(spec.ref, { ...spec, weather: true })
    if (spec.shape === 'rig' && spec.skin && this.library.skinned.has(spec.skin)) {
      return this.library.skinned.create(spec.skin, (slot) => {
        const id = spec.parts?.[slot]
        if (id && id !== 'none') return this.library.createVoxel(id, { scale: 1, palette: spec.palette, finish: spec.clothing?.[slot] })
      })
    }
    if (spec.shape === 'rig' && spec.ref) return this.library.createRig(spec.ref, spec)
    const [w, h, d] = spec.size
    const gKey = `${w}x${h}x${d}:${spec.anchor}`
    let geo = this.boxGeometries.get(gKey)
    if (!geo) {
      geo = new BoxGeometry(w, h, d)
      geo.userData.shared = true
      if (spec.anchor === 'bottom') geo.translate(0, h / 2, 0)
      this.boxGeometries.set(gKey, geo)
    }
    let mat = this.boxMaterials.get(spec.color)
    if (!mat) this.boxMaterials.set(spec.color, (mat = stylize(this.uniforms, new MeshLambertMaterial({ color: spec.color }), { weather: true })))
    const mesh = new Mesh(geo, this.boxFinishes.get(mat, spec.finish))
    mesh.castShadow = mesh.receiveShadow = true
    return mesh
  }

  /** A see-through copy of each mesh drawn only where the real one is hidden (depth test inverted). */
  private applySilhouette(view: Object3D, s: { color: string; opacity: number }): void {
    const key = `${s.color}:${s.opacity}`
    let mat = this.silhouetteMaterials.get(key)
    if (!mat) {
      mat = stylize(
        this.uniforms,
        new MeshBasicMaterial({
          color: s.color,
          transparent: true,
          opacity: s.opacity,
          depthFunc: GreaterDepth,
          depthWrite: false,
          // only where the entity itself was not drawn (stencil != 1)
          stencilWrite: true,
          stencilRef: 1,
          stencilFunc: NotEqualStencilFunc,
          stencilFail: KeepStencilOp,
          stencilZFail: KeepStencilOp,
          stencilZPass: KeepStencilOp,
        }),
      )
      mat.userData.opacity = s.opacity
      this.silhouetteMaterials.set(key, mat)
    }
    const meshes: Mesh[] = []
    view.traverse((o) => {
      const m = o as Mesh
      if (m.isMesh && !m.userData.silhouette && !m.userData.fur && !this.silhouetted.has(m)) meshes.push(m)
    })
    for (const m of meshes) {
      this.silhouetted.add(m)
      m.material = this.stencilWriter(m.material as Material)
      // a skinned mesh's ghost bends with the same skeleton
      let ghost: Mesh
      if (isSkinned(m)) {
        const skinned = new SkinnedMesh(m.geometry, mat)
        skinned.bind(m.skeleton, m.bindMatrix)
        ghost = skinned
      } else ghost = new Mesh(m.geometry, mat)
      ghost.userData.silhouette = true
      ghost.renderOrder = 10
      m.add(ghost)
    }
  }

  private stencilWriter(base: Material): Material {
    let m = this.stencilWriters.get(base)
    if (!m) {
      m = base.clone()
      m.onBeforeCompile = base.onBeforeCompile
      m.customProgramCacheKey = base.customProgramCacheKey
      m.stencilWrite = true
      m.stencilRef = 1
      m.stencilFunc = AlwaysStencilFunc
      m.stencilZPass = ReplaceStencilOp
      this.stencilWriters.set(base, m)
      this.stencilWriterList.push(m)
    }
    return m
  }

  /** A soft round shadow on the ground (or raised snow slab) under (x, y, z). */
  private blob(s: { radius: number; opacity: number }, x: number, y: number, z: number): void {
    // ground under the entity: the first non-air cell at or below its feet, plus any snow slab lift
    const snow = this.lift(x, z)
    let ground = 0
    for (let gy = Math.floor(y - snow + 0.05); gy >= 0; gy--) {
      if (this.world.get(Math.floor(x), gy - 1, Math.floor(z))) {
        ground = gy
        break
      }
    }
    const surface = ground + snow
    const lift = Math.max(0, y - surface)
    this.blobs.push(x, surface + 0.025, z, s.radius * 2 * Math.max(0.5, 1 - lift * 0.3), s.opacity * Math.max(0.2, 1 - lift * 0.5))
  }

  dispose(): void {
    this.unsubRemoved()
    for (const e of [...this.entities.world.with('view')]) {
      e.view.removeFromParent()
      disposeView(e.view)
      this.entities.world.removeComponent(e, 'view')
    }
    this.leaving.dispose()
    this.arriving.clear()
    this.born.length = 0
    this.batches.dispose()
    this.blobs.dispose()
    for (const g of this.boxGeometries.values()) g.dispose()
    this.boxGeometries.clear()
    for (const m of this.boxMaterials.values()) m.dispose()
    this.boxMaterials.clear()
    this.boxFinishes.clear()
    for (const m of this.silhouetteMaterials.values()) m.dispose()
    this.silhouetteMaterials.clear()
    for (const m of this.stencilWriterList) m.dispose()
    this.stencilWriterList.length = 0
  }
}

function disposeView(view: Object3D): void {
  ;(view.userData.skinned as (SkinnedAnim & { dispose?: () => void }) | undefined)?.dispose?.()
  ;(view.userData.dispose as (() => void) | undefined)?.()
  view.traverse((o) => {
    if (o.userData.disposed) return
    const mesh = o as Mesh
    if (o.userData.fur) {
      o.userData.disposed = true
      ;(o as InstancedMesh).dispose()
      if (o.userData.ownMat) ((o as InstancedMesh).material as Material).dispose()
    } else if (o.userData.face) {
      o.userData.disposed = true
      const m = mesh.material as Material | undefined
      m?.dispose()
    }
    if (mesh.isMesh && isSkinned(mesh)) mesh.skeleton?.dispose()
  })
}

function makeBlobTexture(): CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')!
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  grad.addColorStop(0, 'rgba(38,46,76,1)')
  grad.addColorStop(0.48, 'rgba(38,46,76,0.68)')
  grad.addColorStop(0.8, 'rgba(38,46,76,0.18)')
  grad.addColorStop(1, 'rgba(38,46,76,0)')
  g.fillStyle = grad
  g.fillRect(0, 0, 64, 64)
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  return t
}

/** Nothing further off than this (blocks) stands between the camera and who it follows. */
const SIGHT = 16
/** Radius (blocks) an entity without a footprint takes up for culling: a tree with its canopy fits. */
const DEFAULT_RADIUS = 3.5

const placedQuery = (entities: Entities) => entities.world.with('transform')
const walkerQuery = (entities: Entities) => entities.world.with('biped', 'transform', 'view')
const modelQuery = (entities: Entities) => entities.world.with('model')

function neverCulled(o: Object3D): void {
  o.frustumCulled = false
}

function countNodes(o: Object3D): number {
  let n = 1
  const ch = o.children
  for (let i = 0; i < ch.length; i++) n += countNodes(ch[i]!)
  return n
}
