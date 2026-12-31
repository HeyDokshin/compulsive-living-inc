/**
 * Hands that clap. A move turns everyone's arms by the same degrees, so on narrow shoulders the palms would pass through
 * each other and on broad ones stop short. A moment marked `meet` is worked out for each body as its file is read: the
 * arms are turned on until the palms are together in front of the chest.
 */
import { Euler, Matrix3, Matrix4, Quaternion, Vector3, type Object3D } from 'three'
import { within, type MoveKey, type Turn } from './motion'
import type { Standing } from './moves'

/** The palms, in the hands' own axes (the file's units). */
export interface Palms {
  right: Vector3
  left: Vector3
}

const RAD = Math.PI / 180
const ONE = new Vector3(1, 1, 1)
const ROUNDS = 24
/** Degrees: a nudge to see where it takes the palm, and the most an arm is turned on at a time. */
const NUDGE = 0.5
const STRIDE = 12
/** That the palms meet counts for more than how high and how far out they do. */
const HEIGHT = 0.3
/** Keeps the arms from flailing where they are too short to meet (shares of the arm's length, squared). */
const DAMP = 0.02
/** The hands turn back by this share of what the arms turn in, so that they meet flat and not by the fingertips. */
const FLAT = 0.75

type Arm = readonly [upper: number, across: number, fore: number]

/** `key` with its arms turned so that the palms meet. */
export function meetPalms(scene: Object3D, pose: Standing, key: MoveKey, palms: Palms): MoveKey {
  const sides = { R: palms.right, L: palms.left } as const
  const bonesOf = (side: 'R' | 'L', [upper, across, fore]: Arm): Record<string, Turn> => {
    const out = side === 'R' ? 1 : -1
    return {
      [`upper_arm${side}`]: [upper, key.bones[`upper_arm${side}`]?.[1] ?? 0, across * out],
      [`forearm${side}`]: [key.bones[`forearm${side}`]?.[0] ?? 0, key.bones[`forearm${side}`]?.[1] ?? 0, fore * out],
      [`hand${side}`]: [0, 0, -(across + fore) * FLAT * out],
    }
  }
  const started = (side: 'R' | 'L'): Arm => {
    const out = side === 'R' ? 1 : -1
    return [key.bones[`upper_arm${side}`]?.[0] ?? 0, (key.bones[`upper_arm${side}`]?.[2] ?? 0) * out, (key.bones[`forearm${side}`]?.[2] ?? 0) * out]
  }
  const palm = (side: 'R' | 'L', arm: Arm): Vector3 | null => {
    const hand = scene.getObjectByName(`hand${side}`)
    return hand ? sides[side].clone().applyMatrix4(axesOf(hand, pose, { ...key.bones, ...bonesOf(side, arm) })) : null
  }
  const shoulders = (['R', 'L'] as const).map((side) => {
    const o = scene.getObjectByName(`upper_arm${side}`)
    return o ? new Vector3().setFromMatrixPosition(axesOf(o, pose, key.bones)) : null
  })
  const start = [palm('R', started('R')), palm('L', started('L'))]
  if (!start[0] || !start[1] || !shoulders[0] || !shoulders[1]) return key
  const at = start[0].clone().add(start[1]).divideScalar(2)
  at.x = (shoulders[0].x + shoulders[1].x) / 2
  const long = start[0].distanceTo(shoulders[0])
  const bones = { ...key.bones }
  for (const side of ['R', 'L'] as const) {
    let arm = started(side)
    for (let i = 0; i < ROUNDS; i++) arm = nearer(arm, (a) => weighed(palm(side, a)!.sub(at)), DAMP * long * long)
    Object.assign(bones, bonesOf(side, arm))
  }
  return { ...key, bones }
}

const weighed = (v: Vector3) => v.multiply(new Vector3(1, HEIGHT, HEIGHT))

/** One damped step of the arm towards where `off` is nothing. */
function nearer(arm: Arm, off: (arm: Arm) => Vector3, damp: number): Arm {
  const now = off(arm)
  // (how far the palm goes for a radian of each)
  const ways = ([0, 1, 2] as const).map((i) =>
    off(arm.map((v, k) => (k === i ? v + NUDGE : v)) as unknown as Arm)
      .sub(now)
      .divideScalar(NUDGE * RAD),
  ) as [Vector3, Vector3, Vector3]
  const [a, b, c] = ways
  const m = new Matrix3().set(a.dot(a) + damp, a.dot(b), a.dot(c), b.dot(a), b.dot(b) + damp, b.dot(c), c.dot(a), c.dot(b), c.dot(c) + damp)
  const by = new Vector3(a.dot(now), b.dot(now), c.dot(now)).applyMatrix3(m.invert()).multiplyScalar(-1 / RAD)
  return [arm[0] + within(by.x, STRIDE), arm[1] + within(by.y, STRIDE), arm[2] + within(by.z, STRIDE)]
}

/** A bone's own axes in the character's with these bones turned from how they stand. */
export function axesOf(bone: Object3D, pose: Standing, bones: Record<string, Turn>): Matrix4 {
  const out = new Matrix4()
  for (let b: Object3D | null = bone; b; b = b.parent) {
    const turn = bones[b.name]
    let own = pose.stand.get(b.name) ?? b.quaternion
    if (turn) {
      own = pose
        .worldOf(b.parent)
        .invert()
        .multiply(new Quaternion().setFromEuler(new Euler(turn[0] * RAD, turn[1] * RAD, turn[2] * RAD)))
        .multiply(pose.worldOf(b))
    }
    out.premultiply(new Matrix4().compose(b.position, own, ONE))
  }
  return out
}
