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
import { follow } from '../models/motion'
import type { Entities } from '../ecs/Entities'
import type { ModelLibrary } from '../models/ModelLibrary'
import { isSkinned, type SkinnedAnim } from '../models/SkinnedLibrary'
import type { Entity, ModelSpec, TickContext, Transform } from '../types'
import type { VoxelWorld } from '../world/VoxelWorld'
import { BlobBatch, ModelBatches, type PartTilt } from './Batches'
import { lodFurShells, TREE_LOD_DISTANCE } from './lod'
import { advanceLod, type LodState } from './lodTransition'
import type { LampList } from './lamps'
import type { LitZones } from './litZones'
import { stylize } from './style'
import { FootSurfaces } from './FootGround'
import { Shown } from './shownIn'
import { ballOf, type Ball } from './viewBounds'

/**
 * `model` component → three.js `view`, interpolated between simulation ticks.
 * Things outside the picture are hidden; `instanced` models and soft blob shadows are drawn in batches.
 * Also draws optional silhouettes (visible through terrain).
 */
export class EntityRenderer {
  readonly footSurfaces = new FootSurfaces()
  private farMeshes = new WeakMap<Entity, LodState>()
  private prev = new WeakMap<Entity, Transform>()
  /** Parts leaning this frame (a shaken tree's crown), batched or not. */
  private tilts = new WeakMap<Entity, PartTilt>()
  /** Things drawn away from where they are (a fruit on its way down). */
  private offsets = new WeakMap<Entity, { x: number; y: number; z: number; roll: number; wasX: number; wasZ: number }>()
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
    this.blobs = new BlobBatch(uniforms, scene, makeBlobTexture())
    this.batches = new ModelBatches(uniforms, scene, library)
    // things leave softly: the view shrinks away instead of vanishing
    this.unsubRemoved = entities.world.onEntityRemoved.subscribe((e) => {
      this.farMeshes.delete(e)
      const v = e.view
      if (!v) return
      if (!v.parent || !v.visible) {
        v.removeFromParent()
        disposeView(v)
        return
      }
      this.leaving.push({ view: v, t: 0, scale: v.scale.x })
    })
  }

  /** Start of each tick: remember transforms so rendering can interpolate. */
  snapshot(): void {
    for (const e of this.placed) {
      const p = this.prev.get(e)
      if (p) Object.assign(p, e.transform)
      else this.prev.set(e, { ...e.transform })
      const off = this.offsets.get(e)
      if (off) {
        off.wasX = off.x
        off.wasZ = off.z
      }
    }
  }

  readonly posed = new Set<(dt: number) => void>()
  private frame = 0
  /** Entities whose view appeared once (a rebuilt view of the same entity doesn't pop in again). */
  private seen = new WeakSet<Entity>()
  /** Views growing in: view → seconds since it appeared. */
  private arriving = new Map<Object3D, number>()
  private leaving: Array<{ view: Object3D; t: number; scale: number }> = []
  private born: Object3D[] = []
  /** Is an entity at (x, z) drawn? (inside a room only that room's things are) */
  visibleAt: (x: number, z: number) => boolean = () => true
  /** Can a ball show up in the picture? (set by the Renderer from the camera) */
  inView: (x: number, y: number, z: number, r: number) => boolean = () => true
  /**
   * Which drawings a ball belongs in (`Shown`): asked of what `inView` let through, by its own measure. Set by the
   * Renderer on the island; null: all of it in both (a room, where mirrors look outside the picture).
   */
  shownIn: ((x: number, y: number, z: number, r: number) => number) | null = null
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
    const turning = follow(this.turnTime, ctx.dt)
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
      const p = this.prev.get(e) ?? t
      const x = lerp(p.x, t.x, a)
      const z = lerp(p.z, t.z, a)
      const yBase = lerp(p.y, t.y, a)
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
      const rotY = lerpAngle(p.rotY, t.rotY, a)
      const visible = this.inView(x, y, z, r)
      const off = this.offsets.get(e)
      if (view) {
        if (off) {
          view.position.set(x + lerp(off.wasX, off.x, a), y + off.y, z + lerp(off.wasZ, off.z, a))
          view.rotation.z = off.roll
        } else view.position.set(x, y, z)
        const was = view.userData.yaw as number | undefined
        // characters turn rather than snap round (not when they have just appeared or been put elsewhere)
        const turns = was !== undefined && view.visible && (view.userData.skinned || view.userData.rig)
        view.userData.yaw = view.rotation.y = turns ? lerpAngle(was, rotY, turning) : rotY
        view.visible = visible
        // (what is in the picture is decided here, on the rolled world; three's own check is of the flat one. Parts attach later.)
        if (visible && (view.userData.cullNodes === undefined || (this.frame + (e.uid ?? 0)) % 15 === 0)) {
          const nodes = countNodes(view)
          if (view.userData.cullNodes !== nodes) {
            view.userData.cullNodes = nodes
            view.traverse(neverCulled)
            // (one that moves by its bones is measured by its height alone)
            view.userData.ball = view.userData.skinned || view.userData.rig ? CHARACTER : ballOf(view)
            view.userData.shown = undefined
          }
        }
        if (visible) this.showIn(view, off ? null : (view.userData.ball as Ball | null | undefined))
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
      anim?.update(ctx.dt, e.biped && !off && e.biped.action?.name !== 'climb' ? this.footSurfaces.height : undefined)
      const dist = Math.hypot(x - this.focusX, z - this.focusZ)
      const tilt = this.tilts.get(e)
      if (batched) {
        const previous = this.farMeshes.get(e)
        const state = advanceLod(previous, dist, this.lodDistance, this.frame, ctx.dt, this.lodTransition)
        if (!previous) this.farMeshes.set(e, state)
        const px = off ? x + off.x : x
        const py = off ? y + off.y : y
        const pz = off ? z + off.z : z
        const ball = this.shownIn && this.batches.ballOf(spec)
        const shown = ball ? this.ask(ball, px, py, pz, rotY) : Shown.Both
        if (shown !== Shown.Nowhere) this.batches.place(spec, px, py, pz, rotY, tilt, state.far, state.blend, shown !== Shown.Shadow, shown !== Shown.Picture)
      } else if (view && tilt) view.getObjectByName(tilt.part)?.rotation.set(tilt.x, 0, tilt.z)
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
    this.batches.end()
    this.blobs.end()
    // new things grow in — one by one; a whole island appearing at once (a session starts) is just there
    if (this.born.length && this.born.length <= 6) for (const v of this.born) this.arriving.set(v, 0)
    this.born.length = 0
    this.animate(ctx.dt)
    for (const fn of this.posed) fn(ctx.dt)
  }

  /** Where the ball, standing at (x, y, z) turned by `rotY`, is to be drawn. */
  private ask(ball: Ball, x: number, y: number, z: number, rotY: number): number {
    const c = Math.cos(rotY)
    const s = Math.sin(rotY)
    return this.shownIn!(x + c * ball.x + s * ball.z, y + ball.y, z - s * ball.x + c * ball.z, ball.r)
  }

  /** Put the view's parts into the drawings they belong in: only when that changes, or when it has other parts now. */
  private showIn(view: Object3D, ball: Ball | null | undefined): void {
    const shown = this.shownIn && ball ? this.ask(ball, view.position.x, view.position.y, view.position.z, view.rotation.y) : Shown.Both
    if (view.userData.shown === shown) return
    view.userData.shown = shown
    view.traverse((o) => void (o.layers.mask = shown))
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
    for (let i = this.leaving.length - 1; i >= 0; i--) {
      const l = this.leaving[i]!
      l.t += dt
      const k = Math.min(1, l.t / 0.22)
      l.view.scale.setScalar(Math.max(0.001, l.scale * (1 - k * k)))
      if (k >= 1) {
        l.view.removeFromParent()
        disposeView(l.view)
        this.leaving.splice(i, 1)
      }
    }
  }

  /**
   * Lean a part of an entity's model (radians round x and z of the part's pivot, in the entity's own
   * frame) — drawn so until changed; `part` null stands it straight again. Works on instanced models
   * too, so a shaken tree sways where it stands instead of being rebuilt.
   */
  tilt(e: Entity, part: string | null, x = 0, z = 0): void {
    const was = this.tilts.get(e)
    if (part === null) {
      if (was) e.view?.getObjectByName(was.part)?.rotation.set(0, 0, 0)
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
   * models) until changed; `x` null puts it back. Its shadow stays on the ground below its place.
   */
  offset(e: Entity, x: number | null, y = 0, z = 0, roll = 0): void {
    const was = this.offsets.get(e)
    if (x === null) {
      if (was && e.view) e.view.rotation.z = 0
      this.offsets.delete(e)
    } else if (was) {
      was.x = x
      was.y = y
      was.z = z
      was.roll = roll
    } else this.offsets.set(e, { x, y, z, roll, wasX: 0, wasZ: 0 })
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
    for (const l of this.leaving) {
      l.view.removeFromParent()
      disposeView(l.view)
    }
    this.leaving.length = 0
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

/** Round a character, whatever it does or holds (blocks). */
const CHARACTER: Ball = { x: 0, y: 0.9, z: 0, r: 2.2 }

/** Radius (blocks) an entity without a footprint takes up for culling: a tree with its canopy fits. */
const DEFAULT_RADIUS = 3.5

const placedQuery = (entities: Entities) => entities.world.with('transform')
const modelQuery = (entities: Entities) => entities.world.with('model')

const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const lerpAngle = (a: number, b: number, t: number) => {
  const d = ((((b - a) % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2)) - Math.PI
  return a + d * t
}

function neverCulled(o: Object3D): void {
  o.frustumCulled = false
}

function countNodes(o: Object3D): number {
  let n = 1
  const ch = o.children
  for (let i = 0; i < ch.length; i++) n += countNodes(ch[i]!)
  return n
}
