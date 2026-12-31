/** The head of one character on the body of another: one skeleton, two skins, each with its own picture and its own face (`neckCut.ts`). */
import { Bone, Matrix4, Quaternion, Skeleton, SkinnedMesh, Vector3, type InstancedBufferGeometry, type Object3D } from 'three'
import { cutNeck, placeHead, type CutPart } from './neckCut'
import { furGeometry } from './skinFur'
import type { Template } from './skinnedTypes'
import type { Hanging } from './softParts'

/** A side of a character's cut with the fur that grows on it. */
export interface Half extends CutPart {
  fur: InstancedBufferGeometry | null
}
export interface Halves {
  head: Half
  body: Half
}

const skinOf = (scene: Object3D): SkinnedMesh | undefined => {
  let found: SkinnedMesh | undefined
  scene.traverse((o) => void (!found && (o as SkinnedMesh).isSkinnedMesh && (found = o as SkinnedMesh)))
  return found
}

/** The two sides of a character, cut when they are first asked for and kept with its file. Null: nobody has said where its head comes off. */
export function halvesOf(t: Template): Halves | null {
  if (t.halves !== undefined) return t.halves
  const skin = skinOf(t.scene)
  if (!skin || !t.collar) return (t.halves = null)
  const cut = cutNeck(
    skin.geometry,
    t.collar,
    skin.skeleton.bones.map((b) => b.name),
  )
  const furry = [...(t.coats?.values() ?? [])].some((c) => c.fur)
  const half = (part: CutPart): Half => ({ ...part, fur: furry ? furGeometry(part.geometry) : null })
  return (t.halves = { head: half(cut.head), body: half(cut.body) })
}

export interface OtherHead {
  /** From where things are on the head's own body to where they are on this one (bind poses). */
  place: Matrix4
  /** The ears and tails that are left of both. */
  soft: Hanging[]
  /** The two skins and their fur. */
  fur: ReadonlyMap<SkinnedMesh, InstancedBufferGeometry | null>
  /** The skin of the head. */
  skin: SkinnedMesh
}

/** Puts the head of `from` on `body`, a clone of `t`'s scene, in place of its own. Null: one of them cannot be cut. */
export function putHead(body: Object3D, t: Template, from: Template): OtherHead | null {
  const [own, other] = [halvesOf(t), halvesOf(from)]
  const trunk = skinOf(body)
  const donor = skinOf(from.scene)
  if (!own || !other || !trunk || !donor) return null
  const place = placeHead(from.collar!, t.collar!, from.scale / t.scale)
  const { bones: all, boneInverses } = trunk.skeleton
  const bindOf = (name: string): Matrix4 | undefined => boneInverses[all.findIndex((b) => b.name === name)]
  const soft = t.soft.filter((p) => own.body.bones.includes(p.object.name))
  const bones: Bone[] = []
  const binds: Matrix4[] = []
  for (const name of other.head.bones) {
    const hangs = from.soft.find((p) => p.object.name === name)
    const parent = all.find((b) => b.name === (hangs ? hangs.object.parent!.name : name))
    if (!parent) return null
    if (!hangs) {
      bones.push(parent)
      binds.push(bindOf(name)!)
      continue
    }
    const { bone, bind } = softBone(hangs, bindIn(donor, name).premultiply(place), parent, bindOf(parent.name)!)
    soft.push({ ...hangs, object: bone, tip: hangs.tip.clone().multiplyScalar(from.scale / t.scale) })
    bones.push(bone)
    binds.push(bind)
  }
  const skin = new SkinnedMesh(other.head.geometry, donor.material)
  skin.name = 'head'
  skin.bind(new Skeleton(bones, binds), place)
  trunk.geometry = own.body.geometry
  // (its skeleton stays whole: hands, feet and whoever looks for a bone by its number)
  trunk.parent!.add(skin)
  return {
    place,
    soft,
    skin,
    fur: new Map([
      [trunk, own.body.fur],
      [skin, other.head.fur],
    ]),
  }
}

/** Where a bone of `skin` is in the bind pose. */
const bindIn = ({ skeleton }: SkinnedMesh, name: string) => skeleton.boneInverses[skeleton.bones.findIndex((b) => b.name === name)]!.clone().invert()

/** A bone like that of an ear or a bun (`hangs`), standing at `at` in the bind pose, on `parent` (whose bind matrix is `under`). */
function softBone(hangs: Hanging, at: Matrix4, parent: Bone, under: Matrix4): { bone: Bone; bind: Matrix4 } {
  const bone = new Bone()
  // (the body may have parts of the same names)
  bone.name = `head_${hangs.object.name}`
  const [where, turn, one] = [new Vector3(), new Quaternion(), new Vector3()]
  at.decompose(where, turn, one)
  const stands = new Matrix4().compose(where, turn, one.set(1, 1, 1))
  new Matrix4().multiplyMatrices(under, stands).decompose(bone.position, bone.quaternion, one)
  parent.add(bone)
  bone.updateMatrixWorld(true)
  return { bone, bind: stands.invert() }
}
