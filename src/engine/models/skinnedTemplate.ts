/** A skinned character's file made ready: plain materials, borrowed clips, its stride, its poses and the hand that holds things. */
import type { SceneUniforms } from '../render/SceneUniforms'
import {
  AnimationMixer,
  Group,
  MeshLambertMaterial,
  SRGBColorSpace,
  Vector3,
  AnimationClip,
  Quaternion,
  VectorKeyframeTrack,
  type Bone,
  type Material,
  type Mesh,
  type MeshStandardMaterial,
  type Object3D,
} from 'three'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { stylize } from '../render/style'
import { withFormShade } from '../render/characterMaterial'
import { type Overlay } from './moves'
import { fitRootMotion, strideOf } from './rootMotion'
import type { Template } from './skinnedTypes'

export function disposeTemplate(t: Template): void {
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

/** The file's PBR material as the game's own soft Lambert (the same light, form shade and grading as everything else). */
export function plain(uniforms: SceneUniforms, src: MeshStandardMaterial): Material {
  if (src.map) src.map.colorSpace = SRGBColorSpace
  const m = new MeshLambertMaterial({ map: src.map, normalMap: src.normalMap, color: src.color, userData: { shared: true } })
  src.dispose()
  return stylize(uniforms, withFormShade(uniforms, m))
}

/** Another character's clips for this one's skeleton: the same turns of the bones, its own proportions. */
export function borrowClips(from: Template, root: Bone | null): Map<string, AnimationClip> {
  const hips = rootBone(from.scene)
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
export const FEET = [
  ['footL', 'footR'],
  ['LeftFoot', 'RightFoot'],
  ['mixamorigLeftFoot', 'mixamorigRightFoot'],
]
export const FOOT_SAMPLES = 48
/** How far a loop of `clip` carries its character (the file's units), from how the feet move. */
export function measureStride(scene: Object3D, clip: AnimationClip | undefined): number {
  if (!clip) return 0
  const body = cloneSkinned(scene)
  const pair = FEET.find((names) => names.every((n) => body.getObjectByName(n)))
  if (!pair) return 0
  const mixer = new AnimationMixer(body)
  mixer.clipAction(clip).play()
  const at = new Vector3()
  const paths = pair.map((name) => ({ bone: body.getObjectByName(name)!, y: new Float32Array(FOOT_SAMPLES), z: new Float32Array(FOOT_SAMPLES) }))
  for (let i = 0; i < FOOT_SAMPLES; i++) {
    mixer.setTime((i / FOOT_SAMPLES) * clip.duration)
    body.updateMatrixWorld(true)
    for (const p of paths) {
      p.bone.getWorldPosition(at)
      p.y[i] = at.y
      p.z[i] = at.z
    }
  }
  mixer.stopAllAction()
  return strideOf(paths, clip.duration)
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
export const BREATH: Record<string, readonly [number, number, number]> = {
  spine002: [-10, 0, 0],
  spine005: [8, 0, 0],
  shoulderR: [0, 0, 4],
  shoulderL: [0, 0, -4],
}
/** Ten degrees of the rest, the same way: the body leads, the head stays upright and looks where one is going. */
export const LEAN: typeof BREATH = { spine001: [0, 0, -5], spine002: [0, 0, -5], spine005: [0, 8, 6] }
export const PITCH: typeof BREATH = { spine001: [5, 0, 0], spine002: [5, 0, 0], spine005: [-8, 0, 0] }
export const GLANCE: typeof BREATH = { spine002: [0, 1.5, 0], spine004: [0, 3, 0], spine005: [0, 7, 0] }
export const SWAY: typeof BREATH = { spine001: [0, 0, 6], spine002: [0, 0, 4], spine005: [0, 0, -7] }
/** From the wrist to the middle of the palm (rig voxels). */
const PALM = 0.75
const HAND_NAMES = ['handR', 'RightHand', 'mixamorigRightHand', 'hand_r']

export const handOf = (body: Object3D): Object3D | undefined => HAND_NAMES.map((n) => body.getObjectByName(n)).find((o) => !!o)

/** What undoes the right hand's turn when standing with the overlays `over` on. */
export function handTurn(scene: Object3D, stand: ReadonlyMap<string, Quaternion>, over: readonly Overlay[]): Quaternion {
  const out = new Quaternion()
  for (let o: Object3D | null = handOf(scene) ?? null; o; o = o.parent) {
    const name = o.name
    const turn = over.find((v) => v.bone === name)?.turn
    if (turn) out.premultiply(turn)
    out.premultiply(stand.get(name) ?? o.quaternion)
  }
  return out.invert()
}

/**
 * Held items hang off a part named `armR` in rig voxel units (1/12 of a block): give the right hand
 * such a part, so tools sit in the fist of a skinned character as they do on a rig.
 */
export function addHandSocket(body: Object3D, t: Template): void {
  // three.js drops dots and colons from node names: Blender's `hand.R` is `handR`, Mixamo's `mixamorig:RightHand` is `mixamorigRightHand`
  const hand = handOf(body)
  if (!hand) return
  const unscale = new Group()
  unscale.scale.setScalar(1 / t.scale)
  const rigScale = new Group()
  rigScale.scale.setScalar(1 / 12)
  // the palm, up the bone towards the fingers; turned so that the character's axes are the thing's
  const palm = new Group()
  palm.position.y = PALM
  palm.quaternion.copy(t.grip)
  const arm = new Group()
  arm.name = 'armR'
  // a rig's arm has its fist at (0, -3.4, 0.4): put that on the palm
  arm.position.set(0, 3.4, -0.4)
  hand.add(unscale)
  unscale.add(rigScale)
  rigScale.add(palm)
  palm.add(arm)
}
