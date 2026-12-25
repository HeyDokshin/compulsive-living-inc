/** What a character's hands do about the thing in them: close round a handle, or carry it on the open palm. */
import { Group, Quaternion, Vector3, type Object3D, type SkinnedMesh } from 'three'
import { addFist, measureHand, type Fist } from './fist'
import { approach, smooth } from './motion'
import type { Overlay } from './moves'
import type { Template } from './skinnedTypes'

const RIGHT = ['handR', 'RightHand', 'mixamorigRightHand', 'hand_r']
const LEFT = ['handL', 'LeftHand', 'mixamorigLeftHand', 'hand_l']
const named = (body: Object3D, names: readonly string[]) => names.map((n) => body.getObjectByName(n)).find((o) => !!o)
export const handOf = (body: Object3D): Object3D | undefined => named(body, RIGHT)

/** The palm turned up under a small thing: the forearm and the wrist share the turn, about their own length (radians). */
const TRAY = { arm: 0.7, wrist: 0.8 }
/** The arm let down with something hanging from the fist, a little off the leg (degrees about the character's axes). */
export const HANG: Record<string, readonly [number, number, number]> = { upper_armR: [-6, 0, -13] }
/** An arm with something in the hand swings this much less as one walks and runs: what it carries stays off the face. */
const STEADY = 0.78
/** How far the fingers close round a thing on the palm (1: a fist). */
const CUPPED = 0.28
/** …and hang half open when the hand is empty. */
const RELAXED = 0.16
/** From the wrist to the middle of the palm (rig voxels), for a hand nobody could measure. */
const PALM = 0.75
/** A rig's fist, at the end of its arm (rig voxels): things in the hand are placed about it. */
const RIG_FIST = [0, -3.4, 0.4] as const
const VOXEL = 1 / 12

/** Both hands of a file made ready to close. */
export function addFists(scene: Object3D, scale: number): Template['fists'] {
  const meshes: SkinnedMesh[] = []
  scene.traverse((o) => void ((o as SkinnedMesh).isSkinnedMesh && meshes.push(o as SkinnedMesh)))
  const of = (names: readonly string[], side: 1 | -1, name: string): Fist | undefined => {
    const bone = named(scene, names)
    const hand = bone && measureHand(meshes, bone, side, scale)
    return hand ? addFist(meshes, hand, scale, name) : undefined
  }
  return { right: of(RIGHT, -1, 'R'), left: of(LEFT, 1, 'L') }
}

/** The right arm's bones, shoulder to hand, as they are when standing (what a loaded arm keeps to). */
export function armStand(scene: Object3D, stand: ReadonlyMap<string, Quaternion>): Overlay[] {
  const out: Overlay[] = []
  for (let o = handOf(scene) as Object3D | null | undefined, i = 0; o && i < 3; o = o.parent, i++) {
    const turn = stand.get(o.name)
    if (turn) out.push({ bone: o.name, turn })
  }
  return out
}

/** The turns that bring the right palm up. */
export function trayTurn(scene: Object3D): Overlay[] {
  const hand = handOf(scene)
  const arm = hand?.parent
  if (!hand || !arm) return []
  const about = (by: number) => new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), by)
  return [
    { bone: arm.name, turn: about(TRAY.arm) },
    { bone: hand.name, turn: about(TRAY.wrist) },
  ]
}

/**
 * Held items hang off a part named `armR` in rig voxel units (1/12 of a block): give the right hand such a part, so
 * tools sit in the fist of a skinned character as they do on a rig. Things carried on the palm hang off `palmR`, those
 * let down by their bow off `hangR`.
 */
export function addHandSocket(body: Object3D, t: Template): void {
  // three.js drops dots and colons from node names: Blender's `hand.R` is `handR`, Mixamo's `mixamorig:RightHand` is `mixamorigRightHand`
  const hand = handOf(body)
  if (!hand) return
  const unscale = new Group()
  unscale.scale.setScalar(1 / t.scale)
  const rigScale = new Group()
  rigScale.scale.setScalar(VOXEL)
  hand.add(unscale)
  unscale.add(rigScale)
  const fist = t.fists?.right
  // turned so that the character's axes are the thing's
  const socket = (name: string, at: Vector3 | undefined, turn: Quaternion) => {
    const palm = new Group()
    if (at) palm.position.copy(at).divideScalar(VOXEL)
    else palm.position.y = PALM
    palm.quaternion.copy(turn)
    const arm = new Group()
    arm.name = name
    // a rig's arm has its fist lower down: put that on the palm
    arm.position.set(-RIG_FIST[0], -RIG_FIST[1], -RIG_FIST[2])
    rigScale.add(palm)
    palm.add(arm)
  }
  socket('armR', fist?.handle, t.grip)
  if (t.tray) socket('palmR', fist?.palm, t.tray.grip)
  if (t.hang) socket('hangR', fist?.handle, t.hang.grip)
}

interface Laid {
  bone: Object3D
  turn: Quaternion
}
const NONE = new Quaternion()
const part = new Quaternion()

export class Hands {
  private readonly arms: Laid[]
  private readonly still: Laid[]
  private readonly hold: Laid[]
  private readonly right: Laid[]
  private readonly left: Laid[]
  private readonly tray: Laid[]
  private readonly hang: Laid[]
  private readonly fist: Object3D | undefined
  private readonly palm: Object3D | undefined
  private readonly bow: Object3D | undefined
  private arm = 0
  private closed = RELAXED
  private up = 0
  private down = 0
  private both = RELAXED

  constructor(body: Object3D, t: Template) {
    const lay = (list: readonly Overlay[] = []): Laid[] =>
      list.flatMap(({ bone, turn }) => {
        const o = body.getObjectByName(bone)
        return o ? [{ bone: o, turn }] : []
      })
    this.arms = lay(t.arms)
    this.still = lay(t.still)
    this.hold = lay(t.lays.hold)
    this.right = lay(t.fists?.right?.closed)
    this.left = lay(t.fists?.left?.closed)
    this.tray = lay(t.tray?.turn)
    this.hang = lay(t.hang?.turn)
    this.fist = body.getObjectByName('armR')
    this.palm = body.getObjectByName('palmR')
    this.bow = body.getObjectByName('hangR')
  }

  /** Is anything in the right hand? */
  get holding(): boolean {
    return !!(this.fist?.children.length || this.palm?.children.length || this.bow?.children.length)
  }

  /**
   * After the clips. `slide`: share of a blend this frame takes; `free`: how much of the body no one-shot has;
   * `both`: the left hand is on the handle, too; `grabs`: both hold on to something in front.
   */
  update(slide: number, free: number, both: boolean, grabs: boolean): void {
    const grips = !!this.fist?.children.length
    const carries = !!this.palm?.children.length
    const hangs = !!this.bow?.children.length
    this.arm = approach(this.arm, grips || carries ? 1 : 0, slide)
    this.closed = approach(this.closed, grips || hangs || both || grabs ? 1 : carries ? CUPPED : RELAXED, slide)
    this.up = approach(this.up, carries ? 1 : 0, slide)
    this.down = approach(this.down, hangs ? 1 : 0, slide)
    this.both = approach(this.both, both || grabs ? 1 : RELAXED, slide)
    const steady = smooth(this.arm) * free * STEADY
    if (steady > 0) for (const l of this.still) l.bone.quaternion.slerp(l.turn, steady)
    Hands.lay(this.arms, 1)
    Hands.lay(this.hold, smooth(this.arm) * free)
    Hands.lay(this.hang, smooth(this.down) * free)
    Hands.lay(this.tray, smooth(this.up) * free)
    Hands.lay(this.right, smooth(this.closed))
    Hands.lay(this.left, smooth(this.both))
  }

  private static lay(list: readonly Laid[], share: number): void {
    if (share <= 0) return
    for (const l of list) l.bone.quaternion.multiply(part.slerpQuaternions(NONE, l.turn, share))
  }
}
