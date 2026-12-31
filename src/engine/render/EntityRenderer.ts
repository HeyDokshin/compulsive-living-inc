import type { SceneUniforms } from './SceneUniforms'
import { FinishMaterials } from '../models/finishMaterial'
import { BoxGeometry, Group, Mesh, MeshLambertMaterial, type Object3D, type Scene } from 'three'
import type { FootLanding } from '../models/footPlacement'
import { furOf } from '../models/skinFur'
import { disposeView } from './disposeView'
import { countNodes, Ghosts } from './ghost'
import type { Entities } from '../ecs/Entities'
import { ArrivingViews } from './ArrivingViews'
import type { ModelLibrary } from '../models/ModelLibrary'
import { lookOf, type SkinnedAnim } from '../models/SkinnedLibrary'
import type { Entity, ModelSpec, TickContext } from '../types'
import type { VoxelWorld } from '../world/VoxelWorld'
import { BlobBatch, ModelBatches, type PartTilt, type Prop } from './Batches'
import { makeBlobTexture } from './blobTexture'
import { EntityMotion } from './EntityMotion'
import { EntityOffsets, widthAt } from './EntityOffsets'
import { PartTurns } from './PartTurns'
import { isFarCharacter, lodReach, TREE_LOD_DISTANCE } from './lod'
import { advanceLeaves, advanceLod, type LodState } from './lodTransition'
import type { LampList } from './lamps'
import type { LitZones } from './litZones'
import { LeavingViews } from './LeavingViews'
import { HiddenHead } from './ownHead'
import { animOf, PlacedCharacters, type RoundShade } from './PlacedCharacters'
import { Sightline } from './Sightline'
import { StandIns } from './StandIns'
import { stylize } from './style'
import { FootSurfaces } from './FootGround'
import { FootShades } from './footShade'
import { Shown } from './shownIn'
import { ballOf, type Ball } from './viewBounds'
import { WornWeather } from './wornWeather'

/**
 * `model` component → three.js `view`, interpolated between simulation ticks.
 * Things outside the picture are hidden; `instanced` models and soft blob shadows are drawn in batches.
 * Also draws optional silhouettes (visible through terrain).
 */
export class EntityRenderer {
  readonly footSurfaces = new FootSurfaces()
  /** Snow and water on characters. */
  readonly worn: WornWeather
  /** Shade under their feet. */
  readonly feet = new FootShades()
  private farMeshes = new WeakMap<Entity, LodState>()
  /** Where each thing is drawn between two ticks. */
  readonly motion = new EntityMotion()
  /** Parts leaning this frame (a shaken tree's crown), batched or not. */
  private tilts = new WeakMap<Entity, PartTilt>()
  /** Parts of things turned about their hinges. */
  private turns = new PartTurns()
  /** Things drawn away from where they are (a fruit on its way down). */
  private offsets = new EntityOffsets()
  private boxGeometries = new Map<string, BoxGeometry>()
  private boxFinishes = new FinishMaterials()
  private boxMaterials = new Map<string, MeshLambertMaterial>()
  /** Characters show through what hides them. */
  readonly ghosts: Ghosts
  /** Characters who are objects of a room and no entities. */
  readonly rooms: PlacedCharacters
  private models: ReturnType<typeof modelQuery>
  private players: ReturnType<typeof playerQuery>
  private placed: ReturnType<typeof placedQuery>
  private walkers: ReturnType<typeof walkerQuery>
  private blobs: BlobBatch
  readonly batches: ModelBatches
  private unsubRemoved: () => void

  constructor(
    private uniforms: SceneUniforms,
    private scene: Scene,
    private entities: Entities,
    private library: ModelLibrary,
    /** The world being drawn (the ground under blob shadows). */
    public world: VoxelWorld,
  ) {
    this.ghosts = new Ghosts(uniforms)
    this.worn = new WornWeather(uniforms.weather)
    this.models = modelQuery(entities)
    this.players = playerQuery(entities)
    this.placed = placedQuery(entities)
    this.walkers = walkerQuery(entities)
    this.blobs = new BlobBatch(uniforms, scene, makeBlobTexture())
    this.batches = new ModelBatches(uniforms, scene, library)
    this.rooms = new PlacedCharacters(scene, library)
    // (someone's other head can be read at last)
    library.skinned.renew = (view) => {
      for (const e of this.placed) if (e.view === view) return this.refresh(e)
    }
    this.waiting.visible = false
    scene.add(this.waiting)
    // things leave softly: the view shrinks away instead of vanishing
    this.unsubRemoved = entities.world.onEntityRemoved.subscribe((e) => {
      this.farMeshes.delete(e)
      this.offsets.forget(e)
      this.standIns.drop(e)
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
      e.view.position.set(m.x, m.y + this.stand(m.x, m.z, m.y), m.z)
      e.view.rotation.y = m.yaw
    }
  }

  /** Soft shadows asked for this frame by what is no entity: x, y, z, radius, how dark — one after another. */
  private readonly shades: number[] = []
  private shaded = 0
  shade(x: number, y: number, z: number, radius: number, opacity: number): void {
    const { shades } = this
    shades[this.shaded++] = x
    shades[this.shaded++] = y
    shades[this.shaded++] = z
    shades[this.shaded++] = radius
    shades[this.shaded++] = opacity
  }
  readonly posed = new Set<(dt: number) => void>()
  private frame = 0
  /** `pose` began this frame already. */
  private posing = false
  /** Entities whose view appeared once (a rebuilt view of the same entity doesn't pop in again). */
  private seen = new WeakSet<Entity>()
  /** Nobody's things, drawn in the batches while they last. */
  readonly props = new Set<Prop>()
  private readonly arriving = new ArrivingViews()
  private leaving = new LeavingViews(disposeView)
  /** Characters on their way to another file. */
  private readonly standIns = new StandIns()
  /** Who takes a thing that goes (`leaveTo`). */
  private leavingTo = new WeakMap<Entity, Entity>()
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
  lift: (x: number, z: number, y?: number) => number = () => 0
  /** …and for one who stands on their feet: a little way down in the snow; and who is told of their every step. */
  stand: (x: number, z: number, y?: number) => number = () => 0
  landed: FootLanding | null = null
  /** Where lamps on models tell they shine, and how brightly they do now (0…1; set by the Renderer). */
  lamps: LampList | null = null
  lampGlow = 0
  /** Houses with a light of their own: their lamps follow their windows. */
  lit: LitZones | null = null
  /** Camera focus XZ used for tree/bush LOD and character fur-shell distance LOD. */
  focusX = 0
  /** From the camera to who it follows: crowns thin out where they stand in it (aimed by the Renderer). */
  readonly sight = new Sightline()
  /** Who is drawn without a head: the picture is seen from their eyes (null: nobody). */
  headless: Object3D | null = null
  private readonly heads = new HiddenHead()
  /** Seconds a character takes to turn. */
  turnTime = 0
  /** Seconds to crossfade compatible opaque copies. */
  lodTransition = 0
  /** Trees this near (blocks) show the single leaves of their crowns; 0: none do. */
  leafReach = 0
  /** Seconds they take to come out, or to go. */
  leafTime = 0
  /** Light copies of rich things are drawn from this far off (blocks). */
  lodDistance = TREE_LOD_DISTANCE
  /** …nearer as the view draws back: by how many points of the screen a block is, however sharp the picture (`lodReach`). */
  lodPoints = { none: 0, full: 1 }
  pointsPerBlock = 32
  focusZ = 0

  /** Everything on the island that is drawn in batches, made before it comes into view (what stands far off as well). Done when their models have loaded. */
  prepare(): Promise<void> {
    for (const e of this.models) if (this.batched(e.model)) this.batches.prepare(e.model)
    for (const spec of this.expected)
      if (this.batched(spec)) this.batches.prepare(spec)
      else if (!this.waiting.getObjectByName(spec.ref ?? '')) {
        this.waiting.add(this.create(spec))
        // (in a hand no weather lies on it: that is drawn by another program)
        if (spec.shape === 'voxel' && spec.ref) this.waiting.add(this.library.createVoxel(spec.ref))
      }
    return this.library.settled()
  }

  /** What may come onto the island at any moment (what a felled tree leaves): made ready with what stands there. */
  readonly expected = new Set<ModelSpec>()
  /** …and one of each that is drawn by itself, never shown: a program is compiled for what is in the scene. */
  private readonly waiting = new Group()

  private batched(spec: ModelSpec): boolean {
    return !!spec.instanced && !!spec.ref && (spec.shape === 'rig' || (spec.shape === 'voxel' && !this.library.needsDepthSort(spec.ref)))
  }

  /** How near to the player and to where the camera looks things are built before they come into the picture (blocks). */
  reach = Infinity

  /** Where the players are this frame: x, z of each in turn. */
  private readonly stood: number[] = []

  /** Is it to be built, or to stay so? What is built stays a little further than it takes to build it. */
  private wanted(e: Entity, { x, y, z }: { x: number; y: number; z: number }): boolean {
    if (!this.visibleAt(x, z)) return false
    const wide = e.view ? 1.25 : 1
    const reach = this.reach * wide
    if (Math.hypot(x - this.focusX, z - this.focusZ) < reach) return true
    for (let i = 0; i < this.stood.length; i += 2) if (Math.hypot(x - this.stood[i]!, z - this.stood[i + 1]!) < reach) return true
    return this.inView(x, y, z, AHEAD * wide)
  }

  render(ctx: TickContext): void {
    this.frame++
    const a = ctx.alpha
    if (!this.posing) this.pose(ctx)
    this.posing = false
    const motion = this.motion
    const off = this.offsets
    const rich = lodReach(this.lodDistance, this.pointsPerBlock, this.lodPoints.none, this.lodPoints.full)
    this.stood.length = 0
    for (const { transform: at } of this.players) this.stood.push(at.x, at.z)
    this.batches.begin()
    this.blobs.begin()
    for (const e of this.models) {
      const spec = e.model
      const batched = this.batched(spec) && !this.turns.has(e)
      if (!batched && e.transform && !this.wanted(e, e.transform)) {
        // (it was here already when it is built in the end: it does not grow)
        this.seen.add(e)
        // (who is far away is let go of: whole files are theirs alone)
        if (e.view?.userData.skinned) this.takeDown(e, e.view)
        if (!e.view) {
          this.standIns.drop(e)
          continue
        }
      }
      if (!e.view && !batched) {
        const view = this.create(spec, this.turns.of(e))
        this.scene.add(view)
        this.entities.world.addComponent(e, 'view', view)
        if (!this.seen.has(e)) {
          this.seen.add(e)
          // (what falls in from somewhere was there already: it doesn't grow)
          if (!this.offsets.has(e)) this.arriving.add(view)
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
      // (out of the picture as well: whoever comes back into it was in the same snow)
      if (view) this.worn.step(e, view, x, yBase, z, ctx.dt, this.world, (this.frame + (e.uid ?? 0)) % 15 === 0)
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
      const y = yBase + (e.biped ? this.stand : this.lift)(x, z, yBase)
      const visible = this.inView(x, y, z, r)
      const away = off.read(e, a)
      if (view) {
        if (away) {
          view.position.set(x + off.x, y + off.y, z + off.z)
          view.rotation.z = off.roll
          const wide = widthAt(off.tall) * off.size
          view.scale.set(wide, off.tall * off.size, wide)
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
            // (one that moves by its bones is measured by its height alone)
            view.userData.ball = view.userData.skinned ? CHARACTER : ballOf(view)
            view.userData.shown = undefined
          }
        }
        if (visible) this.showIn(view, away ? null : (view.userData.ball as Ball | null | undefined))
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
      const dist = Math.hypot(x - this.focusX, z - this.focusZ)
      const anim = view && this.live(view, dist, ctx.dt, !!e.biped, !away && e.biped?.action?.name !== 'climb')
      const tilt = this.tilts.get(e)
      if (batched) {
        const previous = this.farMeshes.get(e)
        const state = advanceLod(previous, dist, rich, this.frame, ctx.dt, this.lodTransition)
        if (!previous) this.farMeshes.set(e, state)
        const px = away ? x + off.x : x
        const py = away ? y + off.y : y
        const pz = away ? z + off.z : z
        const ball = this.shownIn && this.batches.ballOf(spec)
        const shown = ball ? this.ask(ball, px, py, pz, rotY) : Shown.Both
        if (shown !== Shown.Nowhere) {
          const size = this.sight.share > 0 && dist < SIGHT ? this.batches.size(spec) : null
          const thin = size ? this.sight.thin(e, x, y, z, size.wide, size.high) : 0
          const tall = away ? off.tall : 1
          const by = away ? off.size : 1
          const { far, blend } = state
          const leaves = advanceLeaves(state, dist, this.leafReach, ctx.dt, this.leafTime)
          this.batches.place(spec, px, py, pz, rotY, tilt, far, blend, shown !== Shown.Shadow, shown !== Shown.Picture, tall, thin, by, leaves)
        }
      } else if (view) this.turns.apply(e, view)
      if (!batched && view && tilt) view.getObjectByName(tilt.part ?? '')?.rotation.set(tilt.x, 0, tilt.z)
      if (view && e.silhouette) this.ghosts.frame(view, e.silhouette, y, (this.frame + (e.uid ?? 0)) % 15 === 0)
      if (e.blobShadow) this.shadeUnder(e.blobShadow, anim, x, y, z, yBase)
    }
    this.dt = ctx.dt
    this.rooms.update(this.placedFrame)
    for (const p of this.props) {
      const near = Number(Math.hypot(p.x - this.focusX, p.z - this.focusZ) < this.leafReach)
      this.batches.place(p.model, p.x, p.y, p.z, p.rotY, p.lean, false, 0, true, true, p.tall, 0, p.size, near)
    }
    this.batches.end()
    for (let i = 0; i < this.shaded; i += 5)
      this.blobs.push(this.shades[i]!, this.shades[i + 1]!, this.shades[i + 2]!, this.shades[i + 3]! * 2, this.shades[i + 4]!)
    this.shaded = 0
    this.blobs.end()
    this.arriving.advance(ctx.dt)
    this.leaving.advance(ctx.dt)
    this.standIns.update(ctx.dt)
    this.heads.hide(this.headless)
    for (const fn of this.posed) fn(ctx.dt)
    this.library.pictures.drawn(ctx.dt)
  }

  /** Seconds of the frame `placedFrame` is of. */
  private dt = 0
  /** A frame of one who is no entity (one function for all frames). */
  private readonly placedFrame = (who: Object3D, shade: RoundShade, index: number): void => {
    const { x, y, z } = who.position
    this.worn.step(who, who, x, y, z, this.dt, this.world, (this.frame + index) % 15 === 0)
    if (!this.inView(x, y, z, DEFAULT_RADIUS)) return
    const anim = this.live(who, Math.hypot(x - this.focusX, z - this.focusZ), this.dt, true, true)
    this.shadeUnder(shade, anim, x, y, z, y)
  }

  /** A frame of a character's body, so far from the middle of the view: its fur, its moves; one who `walks` has its feet on the ground, if it `stands` on it now. */
  private live(view: Object3D, dist: number, dt: number, walks: boolean, stands: boolean): SkinnedAnim | undefined {
    furOf(view)?.at(dist)
    const anim = animOf(view)
    if (!anim) return undefined
    const far = isFarCharacter(dist, this.lodDistance)
    if (walks) anim.landed = this.landed
    anim.update(dt, walks && stands && !far ? this.footSurfaces.height : undefined, far)
    return anim
  }

  private shadeUnder(shade: RoundShade, anim: SkinnedAnim | undefined, x: number, y: number, z: number, base: number): void {
    const sunk = anim?.soles ? this.lift(x, z, base) - this.stand(x, z, base) : 0
    this.blob(shade, x, y, z, this.feet.draw(this.blobs, anim, sunk))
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
   * Turn a part of a made thing (`made.parts`: a door, a flag) about its own point: radians round the thing's x, y, z,
   * kept until changed. `part` null: all of them stand as they were drawn.
   */
  turn(e: Entity, part: string | null, x = 0, y = 0, z = 0): void {
    if (part !== null) {
      // (drawn with its likes until now: its own view is no newcomer that grows in)
      if (!e.view && e.model && this.batched(e.model)) this.seen.add(e)
      const first = this.turns.set(e, part, x, y, z)
      // (a door's leaf is cut out of its house once it moves)
      if (first && e.view && e.model?.ref && this.library.cuts(e.model.ref, part)) this.refresh(e)
      return
    }
    if (!this.turns.has(e)) return
    this.turns.forget(e)
    this.refresh(e)
  }

  /**
   * Draw an entity away from where it is (blocks; `roll`: turned over, radians — not for instanced
   * models; `tall`: stretched to this share of its height, its bulk kept; `size`: times its size) until
   * changed; `x` null puts it back. Its shadow stays on the ground below its place. Set from a tick it is
   * mixed between ticks.
   */
  offset(e: Entity, x: number | null, y = 0, z = 0, roll = 0, tall = 1, size = 1): void {
    this.offsets.set(e, x, y, z, roll, tall, size)
  }

  /** When this thing goes, it is drawn into someone's hands instead of shrinking where it lay. */
  leaveTo(e: Entity, to: Entity): void {
    this.leavingTo.set(e, to)
  }

  /** A picture of a thing goes into someone's hands. */
  handTo(prop: Prop, to: Entity): void {
    if (this.props.has(prop)) this.leaving.take(prop, to, () => this.props.delete(prop))
  }

  /** Recreate one entity's view (its `model` changed, e.g. new clothes); a character is seen as it was till those are dyed. */
  refresh(e: Entity): void {
    if (!e.view) return
    this.arriving.forget(e.view)
    this.takeDown(e, e.view, true)
  }

  /** …for good, or till another one is there: a character may stand where it stood in the meantime (`stays`). */
  private takeDown(e: Entity, view: Object3D, stays = false): void {
    // (a head out of the picture would be back in it, round the camera)
    if (stays && view !== this.headless && this.standIns.keep(e, view)) this.showIn(view, null)
    else {
      view.removeFromParent()
      disposeView(view)
    }
    this.entities.world.removeComponent(e, 'view')
  }

  /** Recreate every view (models or rigs changed). `same`: they did not, so characters may be seen as they were till their files come. */
  rebuildAll(same = false): void {
    this.farMeshes = new WeakMap()
    if (!same) this.standIns.clear()
    this.rooms.renew(same)
    for (const e of [...this.entities.world.with('view')]) this.takeDown(e, e.view, same)
    this.batches.clear()
    this.forgetWaiting()
  }

  private forgetWaiting(): void {
    for (const view of this.waiting.children) disposeView(view)
    this.waiting.clear()
  }

  create(spec: ModelSpec, turned?: readonly string[]): Object3D {
    if (spec.shape === 'voxel' && spec.ref) return this.library.createVoxel(spec.ref, { ...spec, weather: true, turned })
    // (till its file is there, or for good if there is none, a character is an empty view over its soft shadow)
    if (spec.shape === 'skinned') {
      return this.library.skinned.create(spec.ref ?? '', {
        ...lookOf(spec),
        part: (slot) => {
          const id = spec.wear?.[slot]
          if (id) return this.library.createVoxel(id, { scale: 1, palette: spec.palette, finish: spec.clothing?.[slot] })
        },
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

  /** A soft round shadow on the ground (or raised snow slab) under (x, y, z): this `share` of it. */
  private blob(s: RoundShade, x: number, y: number, z: number, share: number): void {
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
    this.blobs.push(x, surface + 0.025, z, s.radius * 2 * Math.max(0.5, 1 - lift * 0.3), s.opacity * share * Math.max(0.2, 1 - lift * 0.5))
  }

  dispose(): void {
    this.unsubRemoved()
    this.standIns.clear()
    this.rooms.clear()
    for (const e of [...this.entities.world.with('view')]) this.takeDown(e, e.view)
    this.leaving.dispose()
    this.forgetWaiting()
    this.waiting.removeFromParent()
    this.arriving.clear()
    this.batches.dispose()
    this.blobs.dispose()
    for (const g of this.boxGeometries.values()) g.dispose()
    this.boxGeometries.clear()
    for (const m of this.boxMaterials.values()) m.dispose()
    this.boxMaterials.clear()
    this.boxFinishes.clear()
    this.ghosts.dispose()
  }
}

/** Round a character, whatever it does or holds (blocks). */
const CHARACTER: Ball = { x: 0, y: 0.9, z: 0, r: 2.2 }
/** Nothing further off than this (blocks) stands between the camera and who it follows. */
const SIGHT = 16

/** Radius (blocks) an entity without a footprint takes up for culling: a tree with its canopy fits. */
const DEFAULT_RADIUS = 3.5

/** …and so far beyond the edge of the picture (blocks). */
const AHEAD = 16

const placedQuery = (entities: Entities) => entities.world.with('transform')
const walkerQuery = (entities: Entities) => entities.world.with('biped', 'transform', 'view')
const modelQuery = (entities: Entities) => entities.world.with('model')
const playerQuery = (entities: Entities) => entities.world.with('player', 'transform')

function neverCulled(o: Object3D): void {
  o.frustumCulled = false
}
