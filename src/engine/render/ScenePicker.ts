/** What is under a screen point: a block, the drawn ground, a thing or a person (corrected for the world's curve). */
import { Box3, Vector3 } from 'three'
import type { EngineConfig } from '../engineConfig'
import type { Entities } from '../ecs/Entities'
import type { Entity } from '../types'
import { castLand } from '../world/land/cast'
import { castCurved, CellsPassed, cellUnderSurface, nearestPick, pickCurved, rolledBy, type Vec3, type VoxelHit } from '../world/pick'
import { pickThing, type Box3D, type ThingHit } from '../world/pickThing'
import type { VoxelWorld } from '../world/VoxelWorld'
import type { BlockAtlas } from './BlockAtlas'
import type { EntityRenderer } from './EntityRenderer'
import type { IsoCamera } from './IsoCamera'
import type { Ball } from './viewBounds'

/** How far a pick ray reaches (blocks). */
const PICK_REACH = 1200
/**
 * The drawn ground may lie this far (blocks along the ray) behind the first block the ray enters: past
 * a rounded kerb down to the next level, seen at the camera's angle (one block down is about 1.7).
 */
const PICK_BEHIND = 2
/** How much of the ray's way before what it meets is told of (blocks): along a trench looked into from low down. */
const PICK_PASSED = 12

export interface PickScene {
  dom: HTMLCanvasElement
  iso: IsoCamera
  cfg: EngineConfig
  atlas: BlockAtlas
  entities: EntityRenderer
  /** What may be pointed at (`pickThing`): `pointable`. */
  things: Iterable<Entity>
  curveCenter: Vector3
  /** How fast the world rolls away in the picture now (`uCurve`). */
  curvature: () => number
  /** Is the ground drawn round (not as blocks)? */
  round: () => boolean
  groundLift: (x: number, z: number) => number
}

/** What is drawn, by itself or as an object of a room. */
export const pointable = (entities: Entities): Iterable<Entity> => entities.world.with('transform').where((e) => !!e.model || !!e.placed)

export class ScenePicker {
  private pickOrigin = new Vector3()
  private pickDir = new Vector3()

  constructor(
    private o: PickScene,
    /** The world being drawn: the island's, or a room's. */
    public world: VoxelWorld,
  ) {}

  /** What is meant by a hit, given the empty cells the ray went through last (the hook `world:pick`). */
  meant: (hit: VoxelHit, passed: readonly Vec3[]) => VoxelHit = (hit) => hit

  /** Blocks picking goes through (e.g. a room's walls drawn low for the camera): see `pickThrough`. */
  private readonly pickSkips: Array<(x: number, y: number, z: number) => boolean> = []
  private readonly pickHit = (x: number, y: number, z: number): boolean => {
    if (this.world.get(x, y, z) === 0) return false
    for (const skip of this.pickSkips) if (skip(x, y, z)) return false
    return true
  }

  /** The blocks drawn as land (`landMesher`). */
  private readonly landHit = (x: number, y: number, z: number): boolean => {
    const b = this.world.get(x, y, z)
    if (b === 0 || this.o.atlas.table.kind[b] === 0 || this.o.atlas.table.liquid?.[b] === 1) return false
    for (const skip of this.pickSkips) if (skip(x, y, z)) return false
    return true
  }

  /** Let picking pass through the blocks `skip` says yes to (until the returned function is called). */
  through(skip: (x: number, y: number, z: number) => boolean): () => void {
    this.pickSkips.push(skip)
    return () => {
      const i = this.pickSkips.indexOf(skip)
      if (i >= 0) this.pickSkips.splice(i, 1)
    }
  }

  /** The ray under a screen point, into `pickOrigin` and `pickDir`. */
  private aim(clientX: number, clientY: number): void {
    const r = this.o.dom.getBoundingClientRect()
    const nx = ((clientX - r.left) / r.width) * 2 - 1
    const ny = -((clientY - r.top) / r.height) * 2 + 1
    const cam = this.o.iso.camera
    this.pickOrigin.copy(cam.position)
    this.pickDir.set(nx, ny, 0.5).unproject(cam).sub(this.pickOrigin).normalize()
  }

  private pickCurve() {
    return { k: this.o.curvature(), center: this.o.curveCenter, forward: this.o.iso.forwardXZ() }
  }

  private readonly viewBox = new Box3()
  /** How much room a thing takes: people a body's, what is in the way of walkers its footprint, moving parts that are in nobody's way (an insect) the ball round them. */
  private readonly thingBox = (e: Entity, out: Box3D): boolean => {
    const t = e.transform!
    if (!this.o.entities.visibleAt(t.x, t.z)) return false
    const data = e.view?.userData as { skinned?: object; rig?: string; ball?: Ball | null } | undefined
    const skinned = !!data?.skinned || !!e.placed
    const b = e.blocker
    const parts = data?.rig && !b ? data.ball : null
    if (!skinned && !b && !parts) return false
    const body = this.o.cfg.render.pickBody
    const round = skinned ? body.radius : parts ? Math.hypot(parts.x, parts.z) + parts.r : b?.round
    const w = round ?? (b?.w ?? 1) / 2
    const d = round ?? (b?.d ?? 1) / 2
    out.x0 = t.x - w
    out.x1 = t.x + w
    out.z0 = t.z - d
    out.z1 = t.z + d
    out.y0 = t.y
    out.y1 = t.y + (skinned ? body.height : parts ? parts.y + parts.r : (b?.h ?? 3))
    return true
  }

  /** A mailbox is thinner and lower than its cell: no further than its model goes (what is drawn in batches has none here). */
  private readonly fitThing = (e: Entity, box: Box3D): void => {
    const view = e.view
    if (!view || view.userData.skinned) return
    const v = this.viewBox.setFromObject(view)
    if (v.isEmpty()) return
    box.x0 = Math.max(box.x0, v.min.x)
    box.x1 = Math.min(box.x1, v.max.x)
    box.y1 = Math.min(box.y1, v.max.y)
    box.z0 = Math.max(box.z0, v.min.z)
    box.z1 = Math.min(box.z1, v.max.z)
  }

  /** The thing or person under a screen point in front of the ground hit `within` away, of those `wants` says yes to. */
  pickThing(clientX: number, clientY: number, within: number, wants: (hit: ThingHit) => boolean): ThingHit | null {
    this.aim(clientX, clientY)
    return pickThing(this.o.things, this.pickOrigin, this.pickDir, { within, curve: this.pickCurve(), boxOf: this.thingBox, fit: this.fitThing, wants })
  }

  pick(clientX: number, clientY: number): VoxelHit | null {
    this.aim(clientX, clientY)
    const hit = this.met()
    if (!hit) return null
    // the way there, over the ground as it is drawn: rolled away from the eye, raised by its swells and the snow
    const { pickOrigin: o, pickDir: d } = this
    const lift = this.smooth ? this.o.groundLift(o.x + d.x * hit.t, o.z + d.z * hit.t) : 0
    const from = this.pickFrom.copy(o)
    from.y += rolledBy(o, d, hit.t, this.pickCurve()) - lift
    return this.meant(hit, this.passed.before(from, d, hit.t, PICK_PASSED))
  }

  private readonly pickFrom = new Vector3()
  private readonly passed = new CellsPassed((x, y, z) => this.world.get(x, y, z) === 0)

  /** Is the ground picked as it is drawn, round? */
  private get smooth(): boolean {
    return this.o.cfg.render.terrain.smoothPick && this.o.round()
  }

  /** The block, or the drawn ground, the ray meets first. */
  private met(): VoxelHit | null {
    const o = this.pickOrigin
    const d = this.pickDir
    const curve = this.pickCurve()
    const voxel = pickCurved(o, d, this.pickHit, PICK_REACH, curve)
    if (!this.smooth) return voxel
    const ground = castCurved(
      o,
      d,
      (from) => {
        const top = this.world.height
        let h = castLand(from, d, this.landHit, top, PICK_REACH)
        // the ground swells, small hills rise, and snow lies on it: meet the raised surface (as the curve is met)
        for (let it = 0; it < 2 && h; it++) {
          const lift = this.o.groundLift(h.point.x, h.point.z)
          if (lift <= 0) break
          const next = castLand({ x: from.x, y: from.y - lift, z: from.z }, d, this.landHit, top, PICK_REACH)
          if (!next) break
          h = next
        }
        return h && cellUnderSurface(h, d, this.landHit)
      },
      curve,
    )
    // water is not drawn as ground: the bed under it is never what the cursor means
    const liquid = voxel ? this.o.atlas.table.liquid?.[this.world.get(voxel.x, voxel.y, voxel.z)] === 1 : false
    return nearestPick(voxel, ground, liquid ? 0 : PICK_BEHIND)
  }
}
