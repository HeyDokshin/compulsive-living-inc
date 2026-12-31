/** What a character's hands do about the thing in them: close round a handle, or carry it on the open palm. */
import { Group, Matrix4, Quaternion, Vector3, type Object3D, type SkinnedMesh } from 'three'
import { addFist, measureHand, palmOf, type Fist } from './fist'
import type { Palms } from './meet'
import { approach, smooth } from './motion'
import { overlays, type Overlay, type Standing } from './moves'
import { ArmReach, SECOND } from './reach'
import type { HandSpot, Template } from './skinnedTypes'

const RIGHT = ['handR', 'RightHand', 'mixamorigRightHand', 'hand_r']
const LEFT = ['handL', 'LeftHand', 'mixamorigLeftHand', 'hand_l']
const named = (body: Object3D, names: readonly string[]) => names.map((n) => body.getObjectByName(n)).find((o) => !!o)
export const handOf = (body: Object3D): Object3D | undefined => named(body, RIGHT)

/** The palm turned up under a small thing: the forearm and the wrist share the turn, about their own length (radians). */
const TRAY = { arm: 0.7, wrist: 0.8 }
/** The arm let down with something hanging from the fist, a little off the leg (degrees about the character's axes). */
export const HANG: Record<string, readonly [number, number, number]> = { upper_armR: [-6, 0, -13] }
/** Turned this far from hanging down (cosines) an arm is off a wide body by itself; up to the second it has all of its spread. */
const RAISED = [0.45, 0.8] as const
/** An arm with something in the hand swings this much less as one walks and runs: what it carries stays off the face. */
const STEADY = 0.78
/** How far the fingers close round a thing on the palm (1: a fist). */
const CUPPED = 0.28
/** …and hang half open when the hand is empty. */
const RELAXED = 0.16
/** From the wrist to the middle of the palm (twelfths of a block), for a hand nobody could measure. */
const PALM = 0.75
/** Where the fist is from the part a thing hangs off (twelfths of a block): things in the hand are placed about it. */
const FIST = [0, -3.4, 0.4] as const
const VOXEL = 1 / 12
const NONE = new Quaternion()

const skins = (scene: Object3D): SkinnedMesh[] => {
  const meshes: SkinnedMesh[] = []
  scene.traverse((o) => void ((o as SkinnedMesh).isSkinnedMesh && meshes.push(o as SkinnedMesh)))
  return meshes
}

/** Where the palms are on the hands, for a move that brings them together (null: nobody could measure them). */
export function palmsOf(scene: Object3D, scale: number): Palms | null {
  const meshes = skins(scene)
  const of = (names: readonly string[], side: 1 | -1) => {
    const bone = named(scene, names)
    const hand = bone && measureHand(meshes, bone, side, scale)
    return hand ? palmOf(hand).divideScalar(scale) : null
  }
  const right = of(RIGHT, -1)
  const left = of(LEFT, 1)
  return right && left && { right, left }
}

/** Both hands of a file made ready to close. */
export function addFists(scene: Object3D, scale: number): Template['fists'] {
  const meshes = skins(scene)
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

/** An arm held off a wide body: only as far as it hangs, or one raised over the head would be spread into it. */
export interface Spread extends Overlay {
  /** Where the arm points, in its own axes, and where it does so hanging, in the shoulder's. */
  along: Vector3
  hang: Vector3
}

/** The right and the left arm held so many degrees off the body. */
export function spreadArms(scene: Object3D, pose: Standing, [right, left]: readonly [number, number]): Spread[] {
  return overlays(scene, pose, { upper_armR: [0, 0, -right], upper_armL: [0, 0, left] }).map((o) => {
    const along = scene.getObjectByName(o.bone)!.children[0]?.position.clone().normalize() ?? new Vector3(0, 1, 0)
    return { ...o, along, hang: along.clone().applyQuaternion(pose.stand.get(o.bone) ?? NONE) }
  })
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
 * Held items hang off a part named `armR` that is measured in twelfths of a block: the right hand gets such a part, placed
 * so that a tool's grip is in the fist whatever scale its file is in. Things carried on the palm hang off `palmR`, those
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
    // (things are placed about the fist, lower down on the part: that is put on the palm)
    arm.position.set(-FIST[0], -FIST[1], -FIST[2])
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
/** A hand and the spot in the world it is on. */
interface Placed {
  readonly arm: ArmReach
  /** Where that is and which way the handle runs: kept while the hand leaves it. */
  readonly at: Vector3
  readonly shaft: Vector3
  /** It has a spot now; how far the hand has come to it, and how much of the arm that takes after what the moves do. */
  held: boolean
  taken: number
  share: number
  /** How well it gets there. */
  near: number
}
const placed = (arm: ArmReach): Placed => ({ arm, at: new Vector3(), shaft: new Vector3(), held: false, taken: 0, share: 0, near: 1 })
const part = new Quaternion()
const points = new Vector3()

/** What is seen in this hand: a thing put away while both hands are at something else is not in it. */
function shown(socket: Object3D | undefined): Object3D | undefined {
  if (socket) for (const o of socket.children) if (o.visible) return o
  return undefined
}

export class Hands {
  private readonly arms: (Laid & Spread)[]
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
  /** The left hand and the right one. */
  private readonly placed: readonly [Placed, Placed]
  /** The thing whose second grip `grip` is (null: it has none), where that is in the right hand, and how much the left one is on it. */
  private thing: Object3D | undefined
  private grip: Object3D | null = null
  private readonly at = new Matrix4()
  private taken = 0
  /** How well it gets there: an arm too short for that keeps its hand open. */
  private near = 1

  constructor(body: Object3D, t: Template) {
    const lay = (list: readonly Overlay[] = []): Laid[] =>
      list.flatMap(({ bone, turn }) => {
        const o = body.getObjectByName(bone)
        return o ? [{ bone: o, turn }] : []
      })
    this.arms = (t.arms ?? []).flatMap((a) => {
      const o = body.getObjectByName(a.bone)
      return o ? [{ ...a, bone: o }] : []
    }) as (Laid & Spread)[]
    this.still = lay(t.still)
    this.hold = lay(t.lays.hold)
    this.right = lay(t.fists?.right?.closed)
    this.left = lay(t.fists?.left?.closed)
    this.tray = lay(t.tray?.turn)
    this.hang = lay(t.hang?.turn)
    this.fist = body.getObjectByName('armR')
    this.palm = body.getObjectByName('palmR')
    this.bow = body.getObjectByName('hangR')
    this.placed = [placed(new ArmReach(body, named(body, LEFT), 1, t)), placed(new ArmReach(body, handOf(body), -1, t))]
  }

  /** Is anything in the right hand? */
  get holding(): boolean {
    return !!(shown(this.fist) ?? shown(this.palm) ?? shown(this.bow))
  }

  /** Is this a bone of the left (0) or the right (1) arm? */
  ofArm(side: 0 | 1, bone: Object3D): boolean {
    return this.placed[side].arm.has(bone)
  }

  /** How much the left (0) or the right (1) hand is on its spot in the world. */
  onSpot(side: 0 | 1): number {
    return this.placed[side].share
  }

  /** Before `update`: the spots in the world the hands are on (left, right). `away`: how much of the arms a move has that needs them. */
  place(spots: readonly [HandSpot | null, HandSpot | null], slide: number, away: number): void {
    for (let i = 0; i < 2; i++) {
      const p = this.placed[i]!
      const s = spots[i]
      p.held = !!s
      if (s) {
        p.at.set(s.x, s.y, s.z)
        p.shaft.set(s.dx, s.dy, s.dz)
      }
      p.taken = approach(p.taken, s ? 1 : 0, slide)
      p.share = smooth(p.taken) * (1 - away)
    }
  }

  /** How far a hand on its way to a spot, or on it, is to close (as `Hands.closed`). */
  private static closing(p: Placed): number {
    return p.held && p.share >= smooth(p.taken) / 2 ? p.near : 0
  }

  /**
   * After the clips. `slide`: share of a blend this frame takes; `free`: how much of the body no one-shot has;
   * `both`: the move is made with both hands; `holds`: they hold on to something that is not in them (oars, rungs, a
   * chair pushed along).
   */
  update(slide: number, free: number, both: boolean, holds: boolean): void {
    const thing = shown(this.fist)
    const grips = !!thing
    const carries = !!shown(this.palm)
    const hangs = !!shown(this.bow)
    if (thing && thing !== this.thing) {
      this.thing = thing
      this.grip = thing.getObjectByName(SECOND) ?? null
    }
    const takes = both && grips && !!this.grip
    this.taken = approach(this.taken, takes ? 1 : 0, slide)
    this.arm = approach(this.arm, grips || carries ? 1 : 0, slide)
    this.closed = approach(this.closed, grips || hangs || holds ? 1 : Math.max(carries ? CUPPED : RELAXED, Hands.closing(this.placed[1])), slide)
    this.up = approach(this.up, carries ? 1 : 0, slide)
    this.down = approach(this.down, hangs ? 1 : 0, slide)
    this.both = approach(this.both, holds ? 1 : Math.max(RELAXED, takes ? this.near : 0, Hands.closing(this.placed[0])), slide)
    const steady = smooth(this.arm) * free * STEADY
    if (steady > 0) for (const l of this.still) l.bone.quaternion.slerp(l.turn, steady)
    for (const l of this.arms) {
      const hangs = points.copy(l.along).applyQuaternion(l.bone.quaternion).dot(l.hang)
      l.bone.quaternion.multiply(part.slerpQuaternions(NONE, l.turn, smooth((hangs - RAISED[0]) / (RAISED[1] - RAISED[0]))))
    }
    Hands.lay(this.hold, smooth(this.arm) * free)
    Hands.lay(this.hang, smooth(this.down) * free)
    Hands.lay(this.tray, smooth(this.up) * free)
    Hands.lay(this.right, smooth(this.closed))
    Hands.lay(this.left, smooth(this.both))
  }

  /**
   * Last of all, when everything else has moved the body and what is in the right hand: the hands go to their spots in the
   * world (`gaps`: how far they are from them), and the left one to its handle.
   */
  reach(gaps: [number, number]): void {
    for (let i = 0; i < 2; i++) {
      const p = this.placed[i]!
      if (p.share > 0) p.near = p.arm.to(p.at, p.shaft, p.share)
      gaps[i] = p.held ? p.arm.gap(p.at) : Infinity
    }
    if (this.taken <= 0 || !this.fist) return
    const { thing, grip } = this
    // (the thing is gone from the hand: from where it was the fingers come off as they do from any other)
    if (thing && grip && thing.parent === this.fist) {
      thing.updateMatrix()
      grip.updateMatrix()
      this.at.multiplyMatrices(thing.matrix, grip.matrix)
    }
    this.near = this.placed[0].arm.reach(this.fist, this.at, smooth(this.taken))
  }

  private static lay(list: readonly Laid[], share: number): void {
    if (share <= 0) return
    for (const l of list) l.bone.quaternion.multiply(part.slerpQuaternions(NONE, l.turn, share))
  }
}
