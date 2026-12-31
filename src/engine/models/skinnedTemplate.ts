/** A skinned character's file made ready: plain materials, borrowed clips, its stride, its poses and the hand that holds things. */
import {
  AnimationMixer,
  Matrix4,
  Vector3,
  AnimationClip,
  Quaternion,
  QuaternionKeyframeTrack,
  VectorKeyframeTrack,
  type Bone,
  type Mesh,
  type MeshStandardMaterial,
  type Object3D,
  type SkinnedMesh,
} from 'three'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { type Overlay } from './moves'
import { stretchTurns } from './motion'
import { contactsOf, fitRootMotion, riseOf, strideOf, strideUnder } from './rootMotion'
import { FEET, type Sole } from './footPlacement'
import { handOf } from './hands'
import type { Half } from './otherHead'
import type { Lay, Template } from './skinnedTypes'

export function disposeTemplate(t: Template): void {
  for (const c of t.coats?.values() ?? []) c.fur?.dispose()
  for (const half of Object.values(t.halves ?? {}) as Half[]) {
    half.geometry.dispose()
    half.fur?.dispose()
  }
  t.scene.traverse((o) => {
    const m = o as Mesh
    if (!m.isMesh) return
    m.geometry.dispose()
    const mats = Array.isArray(m.material) ? m.material : [m.material]
    for (const mat of mats) {
      if (!mat) continue
      const std = mat as MeshStandardMaterial
      std.map?.dispose()
      std.normalMap?.dispose()
      mat.dispose()
    }
  })
}

/** The clips of a character's file, ready to play, and the bone that carries them about. */
export interface Motion {
  root: Bone | null
  clips: ReadonlyMap<string, AnimationClip>
}

/** Another character's clips for this one's skeleton: the same turns of the bones, its own proportions. */
export function borrowClips(from: Motion, root: Bone | null): Map<string, AnimationClip> {
  const hips = from.root
  const out = new Map<string, AnimationClip>()
  for (const [name, clip] of from.clips) {
    const tracks = []
    for (const t of clip.tracks) {
      if (t.name.endsWith('.quaternion')) tracks.push(t)
      else if (root && hips && t.name === `${hips.name}.position`)
        tracks.push(new VectorKeyframeTrack(`${root.name}.position`, t.times, fitRootMotion(t.values, hips.position.y, root.position.toArray())))
    }
    out.set(name, new AnimationClip(name, clip.duration, tracks))
  }
  return out
}

/** The bones that swing the legs. */
export const THIGH = /^(thigh[LR]|(mixamorig)?(Left|Right)UpLeg)\.quaternion$/
export const FOOT_SAMPLES = 48

const footPair = (scene: Object3D) => FEET.find((names) => names.every((n) => scene.getObjectByName(n)))
const toeOf = (foot: Object3D): Object3D | undefined => foot.children.find((c) => /toe/i.test(c.name))

/** The soles of a character as it stands in the file: from the vertices its feet hold that are near the ground. */
export function solesOf(scene: Object3D, height: number): Sole[] | undefined {
  const names = footPair(scene)
  if (!names) return undefined
  scene.updateMatrixWorld(true)
  const at = new Vector3()
  const out: Sole[] = []
  for (const name of names) {
    const foot = scene.getObjectByName(name)!
    const toe = toeOf(foot)
    const ankle = foot.getWorldPosition(new Vector3())
    const heel = new Vector3(ankle.x, height, ankle.z)
    const tip = heel.clone()
    const near = height + (ankle.y - height) * 0.3
    scene.traverse((o) => {
      const mesh = o as SkinnedMesh
      if (!mesh.isSkinnedMesh) return
      const mine = [mesh.skeleton.bones.indexOf(foot as Bone), toe ? mesh.skeleton.bones.indexOf(toe as Bone) : -1]
      const { position, skinIndex, skinWeight } = mesh.geometry.attributes
      const held = mine[0]!
      if (held < 0 || !position || !skinIndex || !skinWeight) return
      const toScene = new Matrix4().multiplyMatrices(foot.matrixWorld, mesh.skeleton.boneInverses[held]!).multiply(mesh.bindMatrix)
      for (let i = 0; i < position.count; i++) {
        let share = 0
        for (let c = 0; c < 4; c++) if (mine.includes(skinIndex.getComponent(i, c))) share += skinWeight.getComponent(i, c)
        if (share < 0.5) continue
        at.fromBufferAttribute(position, i).applyMatrix4(toScene)
        if (at.y > near) continue
        heel.z = Math.min(heel.z, at.z)
        tip.z = Math.max(tip.z, at.z)
      }
    })
    // (a boot is round at its ends: it stands a little inside them)
    const round = (tip.z - heel.z) * 0.12
    heel.z += round
    tip.z -= round
    out.push({ heel: foot.worldToLocal(heel), tip: (toe ?? foot).worldToLocal(tip) })
  }
  return out
}

/** How a walk or a run goes over the ground. */
export interface Steps {
  /** How far a loop carries its character (the file's units). */
  stride: number
  /** When each foot, left and right, has the weight on it (0…1, evenly over the loop). */
  contact: readonly [Float32Array, Float32Array]
  /** How far up the body has to go for the soles to be on the ground while they bear the weight (the clips are of other legs). */
  rise: number
}

/** The steps of `clip`, from how the feet move; standing (`role`: idle), both feet on the ground. */
export function measureSteps(scene: Object3D, clip: AnimationClip | undefined, soles: readonly Sole[] | undefined, height: number, role?: string): Steps {
  const none: Steps = { stride: 0, contact: [new Float32Array(1).fill(1), new Float32Array(1).fill(1)], rise: 0 }
  if (!clip) return none
  const body = cloneSkinned(scene)
  const pair = footPair(body)
  if (!pair) return none
  const mixer = new AnimationMixer(body)
  mixer.clipAction(clip).play()
  const at = new Vector3()
  const feet = pair.map((name, i) => {
    const bone = body.getObjectByName(name)!
    const samples = () => ({ y: new Float32Array(FOOT_SAMPLES), z: new Float32Array(FOOT_SAMPLES) })
    return { bone, toe: toeOf(bone), sole: soles?.[i], ankle: samples(), ball: samples() }
  })
  for (let i = 0; i < FOOT_SAMPLES; i++) {
    mixer.setTime((i / FOOT_SAMPLES) * clip.duration)
    body.updateMatrixWorld(true)
    for (const { bone, toe, sole, ankle, ball } of feet) {
      bone.getWorldPosition(at)
      ankle.y[i] = at.y
      ankle.z[i] = at.z
      ball.z[i] = (toe ?? bone).getWorldPosition(at).z
      ball.y[i] = sole ? Math.min(bone.localToWorld(at.copy(sole.heel)).y, (toe ?? bone).localToWorld(at.copy(sole.tip)).y) : ankle.y[i]!
    }
  }
  mixer.stopAllAction()
  const balls = feet.map((f) => f.ball)
  if (role === 'idle') return { ...none, rise: soles ? riseOf(balls, none.contact, height) : 0 }
  // by the ankles first, then by what stands still on the ground: the balls of the feet while they bear the weight
  const ankles = feet.map((f) => f.ankle)
  const about = strideOf(ankles, clip.duration)
  const contact = contactsOf(balls[0]!, balls[1]!, role === 'walk')
  const stride = strideUnder(balls, contact) || about
  return { stride, contact, rise: soles ? riseOf(balls, contact, height) : 0 }
}

/** A loop of a walk goes so many leg lengths: less is a patter, more and the hips have to go down for the legs to reach. */
const STRIDE_LEGS = 3.2
const STRETCH = [0.6, 2.3] as const

/** `clip` with its legs swung so much further, or less far, that a loop of it is a good stride for legs so long (the file's units). */
export function goodStride(scene: Object3D, clip: AnimationClip, soles: readonly Sole[] | undefined, height: number, leg: number): AnimationClip {
  let by = 1
  let out = clip
  // (further swung legs are down at other moments: once more from what came of it)
  for (let i = 0; i < 3; i++) {
    const { stride } = measureSteps(scene, out, soles, height, 'walk')
    if (stride <= 0) return clip
    by = Math.min(STRETCH[1], Math.max(STRETCH[0], (by * leg * STRIDE_LEGS) / stride))
    const tracks = clip.tracks.map((t) => (THIGH.test(t.name) ? new QuaternionKeyframeTrack(t.name, t.times, stretchTurns(t.values, by)) : t))
    out = new AnimationClip(clip.name, clip.duration, tracks)
  }
  return out
}

/** The topmost bone (its parent isn't a bone): the one carrying the root motion. */
export function rootBone(scene: Object3D): Bone | null {
  let found: Bone | null = null
  scene.traverse((o) => {
    if (!found && (o as Bone).isBone && !(o.parent as Bone | null)?.isBone) found = o as Bone
  })
  return found
}

/** A breath in, per degree (about the character's axes): the chest opens, the head stays level. */
type Turns = Record<string, readonly [number, number, number]>
const BREATH: Turns = {
  spine002: [-10, 0, 0],
  spine005: [8, 0, 0],
  shoulderR: [0, 0, 4],
  shoulderL: [0, 0, -4],
}
/** Ten degrees of the rest, the same way: the body leads, the head stays upright and looks where one is going. */
const LEAN: Turns = { spine001: [0, 0, -5], spine002: [0, 0, -5], spine005: [0, 8, 6] }
const PITCH: Turns = { spine001: [5, 0, 0], spine002: [5, 0, 0], spine005: [-8, 0, 0] }
const GLANCE: Turns = { spine002: [0, 1.5, 0], spine004: [0, 3, 0], spine005: [0, 7, 0] }
const LIFT: Turns = { spine002: [-1, 0, 0], spine004: [-3, 0, 0], spine005: [-7, 0, 0] }
/** The weight on the left leg: the hips tip to it, the back and the head stay up. */
const SWAY: Turns = { spine: [0, 0, 9], spine001: [0, 0, -9], spine002: [0, 1, -5], spine005: [0, 0, 4] }
/** A blow comes back up the arms and into the shoulders. */
const JAR: Turns = {
  spine002: [-3, 0, 0],
  spine005: [5, 0, 0],
  upper_armR: [-7, 0, 0],
  forearmR: [-6, 0, 0],
  handR: [8, 0, 0],
  upper_armL: [-6, 0, 0],
  forearmL: [-5, 0, 0],
}
/** The shoulders dropped, the back round, the arms hanging in front. */
const TIRED: Turns = {
  spine001: [5, 0, 0],
  spine002: [8, 0, 0],
  spine004: [4, 0, 0],
  spine005: [7, 0, 0],
  shoulderR: [0, 0, 5],
  shoulderL: [0, 0, -5],
  upper_armR: [-13, 0, 3],
  upper_armL: [-13, 0, -3],
}
/** Over to the foot one stands on: the hips and the back alike, the head half upright. */
const WADDLE: Turns = { spine: [0, 0, -5], spine001: [0, 0, -5], spine005: [0, 0, 5] }
/** Everything laid over the clips, but for what a model brings itself (`hold`, `grab`). */
export const OWN_LAYS: Record<Exclude<Lay, 'hold' | 'grab'>, Turns> = {
  ...{ breath: BREATH, lean: LEAN, pitch: PITCH, glance: GLANCE, lift: LIFT, sway: SWAY, jar: JAR, tired: TIRED, waddle: WADDLE },
}

/** What undoes the right hand's turn when standing with the overlays `over` on. */
export function handTurn(scene: Object3D, stand: ReadonlyMap<string, Quaternion>, over: readonly Overlay[]): Quaternion {
  const out = new Quaternion()
  for (let o: Object3D | null = handOf(scene) ?? null; o; o = o.parent) {
    const name = o.name
    // (laid one over the other: the last is the nearest to the hand)
    for (let i = over.length - 1; i >= 0; i--) if (over[i]!.bone === name) out.premultiply(over[i]!.turn)
    out.premultiply(stand.get(name) ?? o.quaternion)
  }
  return out.invert()
}
