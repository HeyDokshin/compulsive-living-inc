/**
 * Hands that close. The files' fingers are one stiff piece with the hand, so each hand gets three bones of its own as
 * the file loads (the fingers bend in two places, the thumb in one) and its skin beyond the knuckles is handed over to
 * them. Everything is measured on the hand itself: a paw, a wing and a boy's hand close by the same rule.
 */
import { Bone, Matrix4, Quaternion, Vector3, type Object3D, type SkinnedMesh } from 'three'
import { smooth } from './motion'
import type { Overlay } from './moves'
import { boneShare } from './softParts'

/** A hand as its bone has it: +y to the fingertips, the thumb towards +z, the palm towards −x on the right (+x on the left). Blocks. */
export interface Hand {
  bone: Object3D
  /** −1: the palm looks to −x (the right hand). */
  side: 1 | -1
  /** From the wrist to the fingertips. */
  length: number
  /** The middle of the fingers, from the palm's side to the back's, and their half thickness. */
  middle: number
  thick: number
}

export interface Fist {
  /** The turns that close the hand all the way. */
  closed: Overlay[]
  /** The middle of a handle held in the closed hand, and a spot on the open palm (blocks, the bone's axes). */
  handle: Vector3
  palm: Vector3
}

/** Where along the hand the fingers bend (shares of its length), over how much of it, and by how much (radians). */
const KNUCKLE = 0.52
const JOINT = 0.76
const SOFT = 0.24
const BEND = [1.45, 0.95] as const
/** The thumb starts this far (blocks) to its side of the hand's middle and turns in over the handle. */
const WEB = 0.018
const THUMB = [0.8, 0.1] as const
/** Half as thick as a handle that fits: how far off the palm its middle lies. */
const HANDLE = 0.036
/** Skin this far off the hand's bone (blocks) is a sleeve or a cuff, not the hand — but for the ends of spread claws. */
const ASIDE = 0.13
/** The fingers of a paw with long claws bend where those of any hand do (blocks). */
const LONGEST = 0.165

const quantile = (list: number[], share: number): number => list.sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * share))]!

/** What of the skin is held by `bone`, in its axes (blocks). */
export function skinOf(meshes: readonly SkinnedMesh[], bone: Object3D, scale: number): Vector3[] {
  const out: Vector3[] = []
  const to = new Matrix4()
  for (const mesh of meshes) {
    const { skeleton, geometry } = mesh
    const held = skeleton.bones.indexOf(bone as Bone)
    if (held < 0) continue
    const { position, skinIndex, skinWeight } = geometry.attributes
    to.multiplyMatrices(skeleton.boneInverses[held]!, mesh.bindMatrix)
    for (let i = 0; i < position!.count; i++) {
      let own = 0
      for (let c = 0; c < 4; c++) if (skinIndex!.getComponent(i, c) === held) own += skinWeight!.getComponent(i, c)
      if (own > 0.6) out.push(new Vector3().fromBufferAttribute(position!, i).applyMatrix4(to).multiplyScalar(scale))
    }
  }
  return out
}

export function measureHand(meshes: readonly SkinnedMesh[], bone: Object3D, side: 1 | -1, scale: number): Hand | null {
  const skin = skinOf(meshes, bone, scale).filter((p) => p.y > 0 && p.y < 0.22 && Math.hypot(p.x, p.z) < ASIDE)
  const fingers = skin.filter((p) => p.z < WEB)
  if (fingers.length < 12) return null
  const length = Math.min(
    LONGEST,
    quantile(
      fingers.map((p) => p.y),
      0.97,
    ),
  )
  const across = fingers.filter((p) => p.y > length * KNUCKLE).map((p) => p.x)
  if (across.length < 4) return null
  const from = quantile(across, 0.1)
  const to = quantile(across, 0.9)
  return { bone, side, length, middle: (from + to) / 2, thick: (to - from) / 2 }
}

/** The middle of the open palm (blocks, the bone's axes). */
export const palmOf = ({ side, length, middle, thick }: Hand): Vector3 => new Vector3(middle + side * thick, length * KNUCKLE * 0.95, 0)

/** Give the hand its fingers and thumb. `scale`: blocks per unit of the file. */
export function addFist(meshes: readonly SkinnedMesh[], hand: Hand, scale: number, name: string): Fist {
  const { bone, side, length, middle } = hand
  const knuckle = length * KNUCKLE
  const joint = length * JOINT
  const soft = length * SOFT
  const add = (parent: Object3D, label: string, x: number, y: number, z: number): Bone => {
    const b = new Bone()
    b.name = `${label}${name}`
    b.position.set(x / scale, y / scale, z / scale)
    parent.add(b)
    b.updateMatrixWorld(true)
    return b
  }
  const fingers = add(bone, 'fingers', middle, knuckle, 0)
  const tips = add(fingers, 'tips', 0, joint - knuckle, 0)
  const thumb = add(bone, 'thumb', middle, length * 0.3, WEB)
  // (the thumb is what lies past the web, but for the fingers above it)
  const beside = (z: number) => smooth((z - WEB + 0.008) / 0.016)
  const near = (x: number, y: number, z: number) => (y > joint ? 1 : 1 - smooth((Math.hypot(x, z) - ASIDE) / 0.02))
  for (const mesh of meshes) {
    const share = (y: number, from: number) => smooth((y - from + soft / 2) / soft)
    boneShare(mesh, bone as Bone, fingers, scale, (x, y, z) => share(y, knuckle) * (1 - beside(z)) * near(x, y, z))
    boneShare(mesh, fingers, tips, scale, (_x, y) => share(y + knuckle, joint))
    boneShare(mesh, bone as Bone, thumb, scale, (x, y, z) => beside(z) * smooth((y - length * 0.12) / (length * 0.25)) * near(x, y, z))
  }
  const about = (x: number, y: number, z: number, by: number) => new Quaternion().setFromAxisAngle(new Vector3(x, y, z), by)
  return {
    closed: [
      { bone: fingers.name, turn: about(0, 0, 1, -side * BEND[0]) },
      { bone: tips.name, turn: about(0, 0, 1, -side * BEND[1]) },
      { bone: thumb.name, turn: about(0, 1, 0, side * THUMB[0]).multiply(about(0, 0, 1, -side * THUMB[1])) },
    ],
    handle: new Vector3(middle + side * HANDLE * 0.45, knuckle - HANDLE * 0.8, 0),
    palm: palmOf(hand),
  }
}
