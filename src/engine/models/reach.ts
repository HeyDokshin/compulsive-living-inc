/**
 * A hand brought to where it takes hold: the left one to the handle in the right (the moves turn both arms by the same
 * degrees on every body, so where the second hand ends up beside a tool is chance), or either to something in the world.
 * The arm is bent (shoulder and elbow) until its fist is round the shaft at that spot, and the hand turned along it.
 */
import { Matrix4, Quaternion, Vector3, type Object3D } from 'three'
import { reachFor } from './inertia'
import { smooth } from './motion'
import type { Template } from './skinnedTypes'

/** The part of a held thing where the second hand takes hold; its y runs along the handle, to the side of the thumb. */
export const SECOND = 'second'
/** Stretched to this share of its length an arm is straight. It is held out to a grip further off, but the hand does not close there. */
const STRAIGHT = 0.995
const SHORT = [1.04, 1.16] as const
/** Over how much of its length the arm slows down before it is straight (an elbow would snap): on the grip, and on top of that on the way to it. */
const SOFT = [0.03, 0.35] as const
/** An almost straight arm bends its elbow out and down: how much that counts against the bend it has. */
const ELBOW = 0.25

const shoulder = new Vector3()
const elbow = new Vector3()
const wrist = new Vector3()
const spot = new Vector3()
const shaft = new Vector3()
const aim = new Vector3()
const side = new Vector3()
const from = new Vector3()
const to = new Vector3()
const nowhere = new Vector3()
const grip = new Matrix4()
const qBody = new Quaternion()
const qParent = new Quaternion()
const qUpper = new Quaternion()
const qFore = new Quaternion()
const qHand = new Quaternion()
const wasUpper = new Quaternion()
const wasFore = new Quaternion()
const wasHand = new Quaternion()
const turn = new Quaternion()
const size = new Vector3()
const turnOf = (m: Matrix4, q: Quaternion) => m.decompose(nowhere, q, size)

export class ArmReach {
  private readonly upper: Object3D | null
  private readonly fore: Object3D | null
  /** The middle of a handle in the closed fist (the file's units, the hand's axes). */
  private readonly handle: Vector3 | null

  constructor(
    private readonly body: Object3D,
    private readonly hand: Object3D | undefined,
    /** 1: the left arm (its elbow goes out to +x). */
    private readonly side: 1 | -1,
    t: Template,
  ) {
    this.fore = hand?.parent ?? null
    this.upper = this.fore?.parent ?? null
    this.handle = (side > 0 ? t.fists?.left : t.fists?.right)?.handle.clone().divideScalar(t.scale) ?? null
  }

  /** Is this one of the arm's own bones, shoulder to hand? */
  has(bone: Object3D): boolean {
    return bone === this.upper || bone === this.fore || bone === this.hand
  }

  /** How far the middle of the fist is from a spot in the world now (blocks); Infinity for a hand nobody could measure. */
  gap(at: Vector3): number {
    const { hand, handle } = this
    if (!hand || !handle) return Infinity
    hand.updateWorldMatrix(true, false)
    return from.copy(handle).applyMatrix4(hand.matrixWorld).distanceTo(at)
  }

  /** Bring the hand to a grip (`at` in the other one's `socket`): see `to`. */
  reach(socket: Object3D, at: Matrix4, share: number): number {
    socket.updateWorldMatrix(true, false)
    grip.multiplyMatrices(socket.matrixWorld, at)
    return this.to(spot.setFromMatrixPosition(grip), shaft.setFromMatrixColumn(grip, 1).normalize(), share, false)
  }

  /**
   * Bring the hand to a `spot` in the world by `share` of the way, the `shaft` (a unit) running through it to the side of
   * the thumb. Returns how well it gets there (0: too far for this arm). `exact`: the arm once more after the hand has its
   * turn (a second hand does without: its move brings it close).
   */
  to(spot: Vector3, shaft: Vector3, share: number, exact = true): number {
    const { body, upper, fore, hand, handle } = this
    if (!upper?.parent || !fore || !hand || !handle) return 0
    hand.updateWorldMatrix(true, false)
    shoulder.setFromMatrixPosition(upper.matrixWorld)
    elbow.setFromMatrixPosition(fore.matrixWorld)
    wrist.setFromMatrixPosition(hand.matrixWorld)
    turnOf(body.matrixWorld, qBody)
    turnOf(upper.parent.matrixWorld, qParent)
    turnOf(upper.matrixWorld, qUpper)
    turnOf(fore.matrixWorld, qFore)
    turnOf(hand.matrixWorld, qHand)
    const scale = size.x
    const a = shoulder.distanceTo(elbow)
    const b = elbow.distanceTo(wrist)
    wasUpper.copy(upper.quaternion)
    wasFore.copy(fore.quaternion)
    wasHand.copy(hand.quaternion)
    let far = 0
    // (the hand turns with the arm, and where the wrist goes depends on how it is turned: twice is near enough)
    for (let i = 0; i < 2; i++) {
      this.along(shaft)
      far = this.bend(spot, scale, a, b, share)
      if (far === 0) return 0
      qHand.multiplyQuaternions(qFore, wasHand)
    }
    this.along(shaft)
    if (exact) far = this.bend(spot, scale, a, b, share)
    if (far === 0) return 0
    upper.quaternion.copy(wasUpper).slerp(turn.copy(qParent).invert().multiply(qUpper), share)
    fore.quaternion.copy(wasFore).slerp(turn.copy(qUpper).invert().multiply(qFore), share)
    hand.quaternion.copy(wasHand).slerp(turn.copy(qFore).invert().multiply(qHand), share)
    return 1 - smooth((far / (a + b) - SHORT[0]) / (SHORT[1] - SHORT[0]))
  }

  /** The hand turned the short way until a handle in its fist (its z) lies along the shaft. */
  private along(shaft: Vector3): void {
    from.set(0, 0, 1).applyQuaternion(qHand)
    qHand.premultiply(turn.setFromUnitVectors(from, shaft))
  }

  /**
   * Shoulder and elbow bent so that the fist, turned as it is, comes to `spot`; the elbow keeps to the side it bends to.
   * Returns how far from the shoulder the wrist should be (0: in it, there is no way to bend).
   */
  private bend(spot: Vector3, scale: number, a: number, b: number, share: number): number {
    from.copy(this.handle!).multiplyScalar(scale).applyQuaternion(qHand)
    aim.subVectors(spot, from).sub(shoulder)
    const far = aim.length()
    if (far < 1e-5) return 0
    const soft = (a + b) * (SOFT[0] + SOFT[1] * (1 - share))
    aim.divideScalar(far)
    from.subVectors(wrist, shoulder).normalize()
    side.subVectors(elbow, shoulder)
    side.addScaledVector(from, -side.dot(from))
    side.addScaledVector(to.set(0.6 * this.side, -0.8, 0).applyQuaternion(qBody), (a + b) * ELBOW)
    side.applyQuaternion(turn.setFromUnitVectors(from, aim))
    side.addScaledVector(aim, -side.dot(aim)).normalize()
    const long = Math.max(Math.abs(a - b) + 1e-4, reachFor(far, (a + b) * STRAIGHT, soft))
    const along = (a * a + long * long - b * b) / (2 * long)
    // the upper arm to the new elbow, the forearm on to the wrist
    to.copy(side)
      .multiplyScalar(Math.sqrt(Math.max(0, a * a - along * along)))
      .addScaledVector(aim, along)
    side.copy(aim).multiplyScalar(long).sub(to).normalize()
    from.subVectors(elbow, shoulder).normalize()
    turn.setFromUnitVectors(from, to.normalize())
    qUpper.premultiply(turn)
    from.subVectors(wrist, elbow).normalize().applyQuaternion(turn)
    qFore.premultiply(turn).premultiply(turn.setFromUnitVectors(from, side))
    // (as they are now, for the second time)
    elbow.copy(to).multiplyScalar(a).add(shoulder)
    wrist.copy(side).multiplyScalar(b).add(elbow)
    return far
  }
}
