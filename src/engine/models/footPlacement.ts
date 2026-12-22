import { Quaternion, Vector3, type Object3D } from 'three'
import { approach, follow } from './motion'

/** Height of the drawn support near the visual root, or undefined over water, air or a tall obstacle. */
export type FootGround = (x: number, z: number, rootY: number, reach: number) => number | undefined

export const FEET = [
  ['footL', 'footR'],
  ['LeftFoot', 'RightFoot'],
  ['mixamorigLeftFoot', 'mixamorigRightFoot'],
] as const

const LOCK_TIME = 0.045
const RELEASE_TIME = 0.09
const PELVIS_TIME = 0.09
const MAX_SLOPE = 0.65
/** A foot holds its ground only while the body turns less than this over it (radians). */
const MAX_TWIST = 0.6
const WORLD_UP = new Vector3(0, 1, 0)

function chain(foot: Object3D, body: Object3D, sole: number) {
  const shin = foot.parent
  const thigh = shin?.parent
  if (!shin || !thigh || !thigh.parent || !foot.position.lengthSq() || !shin.position.lengthSq()) return null
  const at = foot.getWorldPosition(new Vector3())
  return {
    foot,
    shin,
    thigh,
    sole: Math.max(0, body.worldToLocal(at).y - sole),
    upper: shin.position.length(),
    lower: foot.position.length(),
    anchor: new Vector3(),
    ankle: new Vector3(),
    target: new Vector3(),
    rotation: new Quaternion(),
    anchorRotation: new Quaternion(),
    anchorYaw: 0,
    thighPose: new Quaternion(),
    shinPose: new Quaternion(),
    footPose: new Quaternion(),
    planted: false,
    weight: 0,
    support: false,
  }
}
type Leg = NonNullable<ReturnType<typeof chain>>

/** Postprocess the sampled gait pose. Bone lengths, knee bend direction and the clip's swing are retained. */
export class FootPlacement {
  private readonly root = new Vector3()
  private readonly lastRoot = new Vector3()
  private readonly hipsPose = new Vector3()
  private readonly hip = new Vector3()
  private readonly knee = new Vector3()
  private readonly aim = new Vector3()
  private readonly bend = new Vector3()
  private readonly old = new Vector3()
  private readonly next = new Vector3()
  private readonly turn = new Quaternion()
  private readonly parent = new Quaternion()
  private readonly sceneScale = new Vector3()
  private haveRoot = false
  private applied = false
  private pelvis = 0
  slope = 0

  static bind(body: Object3D, hips: Object3D, sole: number): FootPlacement | null {
    for (const [left, right] of FEET) {
      const a = body.getObjectByName(left)
      const b = body.getObjectByName(right)
      if (!a || !b) continue
      const l = chain(a, body, sole)
      const r = chain(b, body, sole)
      if (l && r) return new FootPlacement(body, hips, [l, r])
    }
    return null
  }

  private constructor(
    private readonly body: Object3D,
    private readonly hips: Object3D,
    private readonly legs: readonly [Leg, Leg],
  ) {}

  /** Overlays written onto untracked bones must not accumulate in the mixer. */
  restore(): void {
    if (!this.applied) return
    this.hips.position.copy(this.hipsPose)
    for (const leg of this.legs) {
      leg.thigh.quaternion.copy(leg.thighPose)
      leg.shin.quaternion.copy(leg.shinPose)
      leg.foot.quaternion.copy(leg.footPose)
    }
    this.applied = false
  }

  reset(): void {
    this.haveRoot = false
    this.pelvis = 0
    this.slope = 0
    for (const leg of this.legs) {
      leg.planted = false
      leg.weight = 0
    }
  }

  update(dt: number, ground: FootGround, influence: number, yaw: number): void {
    if (influence <= 0.01) return this.reset()
    this.body.getWorldPosition(this.root)
    const scale = this.body.getWorldScale(this.sceneScale).y
    if (scale <= 1e-5) return this.reset()
    if (this.haveRoot && this.lastRoot.distanceToSquared(this.root) > scale * scale * 1.44) this.reset()
    this.lastRoot.copy(this.root)
    this.haveRoot = true

    let lower = 0
    for (const leg of this.legs) {
      const length = (leg.upper + leg.lower) * scale
      const reach = length * 0.56
      const sole = leg.sole * scale
      const ankle = leg.foot.getWorldPosition(leg.ankle)
      leg.foot.getWorldQuaternion(leg.rotation)
      const lift = Math.max(0, ankle.y - this.root.y - sole)
      const floor = ground(ankle.x, ankle.z, this.root.y, reach)
      if (leg.planted) {
        const held = ground(leg.anchor.x, leg.anchor.z, this.root.y, reach)
        const drift = Math.hypot(leg.anchor.x - ankle.x, leg.anchor.z - ankle.z)
        const twist = Math.abs(Math.atan2(Math.sin(yaw - leg.anchorYaw), Math.cos(yaw - leg.anchorYaw)))
        if (twist > MAX_TWIST || held === undefined || Math.abs(held + sole - leg.anchor.y) > length * 0.18 || lift > length * 0.28 || drift > length * 0.55)
          leg.planted = false
        else leg.anchor.y = held + sole
      } else if (floor !== undefined && lift < length * 0.14 && floor + sole - ankle.y < length * 0.45 && leg.weight === 0) {
        leg.anchor.set(ankle.x, floor + sole, ankle.z)
        leg.anchorRotation.copy(leg.rotation)
        leg.anchorYaw = yaw
        leg.planted = true
      }
      leg.weight = approach(leg.weight, leg.planted ? 1 : 0, dt / (leg.planted ? LOCK_TIME : RELEASE_TIME))
      leg.target.copy(ankle)
      leg.support = floor !== undefined || leg.weight > 0
      if (!leg.support) continue

      leg.rotation.slerp(leg.anchorRotation, leg.weight * influence)
      if (floor !== undefined) leg.target.y = Math.max(ankle.y, floor + sole + lift)
      leg.target.lerp(leg.anchor, leg.weight).lerp(ankle, 1 - influence)
      if (leg.weight > 0) {
        // Bring the hips down only enough for the loaded leg to reach a low tread.
        leg.thigh.getWorldPosition(this.hip)
        const sideways = Math.hypot(this.hip.x - leg.target.x, this.hip.z - leg.target.z)
        const vertical = Math.sqrt(Math.max(0, (length * 0.99) ** 2 - sideways ** 2))
        lower = Math.min(lower, Math.max(-length * 0.34, leg.target.y + vertical - this.hip.y) * leg.weight)
      }
    }

    this.hipsPose.copy(this.hips.position)
    for (const leg of this.legs) {
      leg.thighPose.copy(leg.thigh.quaternion)
      leg.shinPose.copy(leg.shin.quaternion)
      leg.footPose.copy(leg.foot.quaternion)
    }
    this.applied = true
    this.pelvis += (lower - this.pelvis) * follow(PELVIS_TIME, dt)
    this.hips.getWorldPosition(this.hip)
    this.hip.y += this.pelvis
    this.hips.parent?.worldToLocal(this.hip)
    this.hips.position.copy(this.hip)
    for (const leg of this.legs) if (leg.support) this.solve(leg, scale)

    const span = (this.legs[0].upper + this.legs[0].lower) * scale * 0.6
    const dx = Math.sin(yaw) * span
    const dz = Math.cos(yaw) * span
    const forward = ground(this.root.x + dx, this.root.z + dz, this.root.y, span)
    const back = ground(this.root.x - dx, this.root.z - dz, this.root.y, span)
    const grade = forward === undefined || back === undefined ? 0 : (forward - back) / (2 * span)
    this.slope += (Math.max(-MAX_SLOPE, Math.min(MAX_SLOPE, grade)) * influence - this.slope) * follow(PELVIS_TIME, dt)
  }

  private solve(leg: Leg, scale: number): void {
    leg.foot.getWorldPosition(this.old)
    if (this.old.distanceToSquared(leg.target) < 1e-10) {
      this.orientFoot(leg)
      return
    }
    leg.thigh.getWorldPosition(this.hip)
    leg.shin.getWorldPosition(this.knee)
    const a = leg.upper * scale
    const b = leg.lower * scale
    this.aim.subVectors(leg.target, this.hip)
    const distance = this.aim.length()
    if (distance < 1e-5) return
    this.aim.divideScalar(distance)
    const reach = Math.max(Math.abs(a - b) + 1e-5, Math.min(distance, (a + b) * 0.998))
    leg.target.copy(this.hip).addScaledVector(this.aim, reach)
    this.bend.subVectors(this.knee, this.hip)
    this.bend.addScaledVector(this.aim, -this.bend.dot(this.aim))
    if (this.bend.lengthSq() < 1e-8) {
      this.bend.set(0, 0, 1).transformDirection(this.body.matrixWorld)
      this.bend.addScaledVector(this.aim, -this.bend.dot(this.aim))
      if (this.bend.lengthSq() < 1e-8) this.bend.crossVectors(this.aim, WORLD_UP)
    }
    const along = (a * a + reach * reach - b * b) / (2 * reach)
    this.next
      .copy(this.aim)
      .multiplyScalar(along)
      .addScaledVector(this.bend.normalize(), Math.sqrt(Math.max(0, a * a - along * along)))
    this.old.subVectors(this.knee, this.hip)
    this.rotate(leg.thigh, this.old, this.next)
    leg.shin.getWorldPosition(this.knee)
    leg.foot.getWorldPosition(this.old).sub(this.knee)
    this.next.subVectors(leg.target, this.knee)
    this.rotate(leg.shin, this.old, this.next)
    this.orientFoot(leg)
  }

  private orientFoot(leg: Leg): void {
    leg.shin.getWorldQuaternion(this.parent).invert()
    leg.foot.quaternion.multiplyQuaternions(this.parent, leg.rotation)
  }

  private rotate(bone: Object3D, from: Vector3, to: Vector3): void {
    this.turn.setFromUnitVectors(from.normalize(), to.normalize())
    bone.parent!.getWorldQuaternion(this.parent)
    this.turn.multiply(this.parent)
    this.parent.invert()
    bone.quaternion.premultiply(this.turn.premultiply(this.parent))
  }
}
