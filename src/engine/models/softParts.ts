/**
 * Ears, tails, bags and hems of a skinned character: the files have no bones for them, so each gets one
 * of its own as the file loads, and the body's vertices around it are handed over (all the way at its
 * end, not at all at its root). Shadows and silhouettes bend along: it is the same skeleton.
 */
import { Bone, BufferAttribute, Matrix4, Vector3, type Object3D, type SkinnedMesh } from 'three'
import { smooth } from './motion.ts'
import type { Twitch, Wag } from './softDrive'
import type { ModelDef } from './defs'

export type SoftPart = NonNullable<NonNullable<ModelDef['skinned']>['soft']>[number]

/** Something that trails behind what it hangs on. */
export interface Hanging {
  object: Object3D
  /** From its root to its end, in the axes of what it hangs on. */
  tip: Vector3
  /** Swings a second, how soon they die down (1: no swing at all), degrees it bends at most. */
  freq: number
  damp: number
  most: number
  /** How far the body it carries reaches below its end (the file's units, at rest): so far over the ground it stays. */
  under?: number
  /** So many times its size under a hat that covers the head. */
  tuck?: number
  /** What it does by itself, and what it turns about then (a unit, in the axes of what it hangs on). */
  wag?: Wag & { about: Vector3 }
  twitch?: Twitch & { about: Vector3 }
}

/** How much of the body at (x, y, z) (bind pose, the file's units) goes with a part: 0…1. */
export function softShare(p: Pick<SoftPart, 'from' | 'to' | 'size' | 'ramp' | 'edge'>, x: number, y: number, z: number): number {
  const ax = p.to[0] - p.from[0]
  const ay = p.to[1] - p.from[1]
  const az = p.to[2] - p.from[2]
  const px = x - p.from[0]
  const py = y - p.from[1]
  const pz = z - p.from[2]
  const along = (px * ax + py * ay + pz * az) / (ax * ax + ay * ay + az * az)
  if (along <= 0) return 0
  const t = Math.min(1, along)
  const off = Math.hypot((px - ax * t) / p.size[0], (py - ay * t) / p.size[1], (pz - az * t) / p.size[2])
  return smooth(t / p.ramp) * (1 - smooth((off - 1) / p.edge))
}

/** Hand `share` of a vertex to bone `bone`: in place of the bone that held it least, the rest keep their proportions. */
function handOver(index: BufferAttribute, weight: BufferAttribute, vertex: number, bone: number, share: number): void {
  let least = 0
  let sum = 0
  for (let c = 0; c < 4; c++) {
    const w = weight.getComponent(vertex, c)
    sum += w
    if (w < weight.getComponent(vertex, least)) least = c
  }
  const others = sum - weight.getComponent(vertex, least)
  const keep = others > 0 ? (1 - share) / others : 0
  for (let c = 0; c < 4; c++) weight.setComponent(vertex, c, weight.getComponent(vertex, c) * keep)
  index.setComponent(vertex, least, bone)
  weight.setComponent(vertex, least, others > 0 ? share : 1)
}

/** A part and, of a pair, the one on the other side. */
export const sides = (p: SoftPart): SoftPart[] => (p.mirror ? [p, { ...p, from: [-p.from[0], p.from[1], p.from[2]], to: [-p.to[0], p.to[1], p.to[2]] }] : [p])

/** Give the body (as it stands in the file) a bone for each part it has the parent bone of. */
export function addSoftBones(scene: Object3D, parts: readonly SoftPart[]): Hanging[] {
  const out: Hanging[] = []
  scene.updateMatrixWorld(true)
  const meshes: SkinnedMesh[] = []
  scene.traverse((o) => void ((o as SkinnedMesh).isSkinnedMesh && meshes.push(o as SkinnedMesh)))
  const inScene = new Matrix4().copy(scene.matrixWorld).invert()
  const place = new Matrix4()
  for (const [i, part] of parts.flatMap(sides).entries()) {
    const parent = scene.getObjectByName(part.bone)
    if (!parent) continue
    const bone = new Bone()
    bone.name = `soft${i}`
    // from the character's axes into the parent bone's
    place.multiplyMatrices(inScene, parent.matrixWorld).invert()
    bone.position.set(...part.from).applyMatrix4(place)
    const tip = new Vector3(...part.to).applyMatrix4(place).sub(bone.position)
    parent.add(bone)
    bone.updateMatrixWorld(true)
    let low = part.to[1]
    for (const mesh of meshes) low = Math.min(low, take(mesh, parent as Bone, bone, part, inScene))
    const hanging: Hanging = { object: bone, tip, freq: part.freq, damp: part.damp, most: part.most, under: part.to[1] - low, tuck: part.tuck }
    // a tail goes to its left, or up; an ear goes back
    if (part.wag) hanging.wag = { ...part.wag, about: aboutFor(part, part.wag.up ? UP : aside(part), place) }
    if (part.twitch) hanging.twitch = { ...part.twitch, about: aboutFor(part, BACK, place) }
    out.push(hanging)
  }
  return out
}

const UP = new Vector3(0, 1, 0)
const BACK = new Vector3(0, 0, -1)

const alongOf = (part: SoftPart) => new Vector3(...part.to).sub(new Vector3(...part.from))
/** To the left of a tail that points back, along the ground (of one that hangs straight down: to the character's left). */
function aside(part: SoftPart): Vector3 {
  const way = alongOf(part).cross(UP)
  return way.lengthSq() > 1e-8 ? way : way.set(1, 0, 0)
}
/** What a part turns about for its end to go `way` (the character's axes); given in the axes `place` leads to. */
const aboutFor = (part: SoftPart, way: Vector3, place: Matrix4) => alongOf(part).cross(way).transformDirection(place)

/** Returns how low the skin that went with it reaches. */
function take(mesh: SkinnedMesh, parent: Bone, bone: Bone, part: SoftPart, inScene: Matrix4): number {
  let low = Infinity
  // where the file's vertices are, in the character's axes
  giveSkin(mesh, parent, bone, new Matrix4().multiplyMatrices(inScene, parent.matrixWorld), (x, y, z) => {
    const share = softShare(part, x, y, z)
    if (share > 0.5) low = Math.min(low, y)
    return share
  })
  return low
}

/** Hand the skin that `parent` holds over to `bone`, a new child of it: `share` of it by the place in the parent's axes (times `scale`). */
export function boneShare(mesh: SkinnedMesh, parent: Bone, bone: Bone, scale: number, share: (x: number, y: number, z: number) => number): void {
  const held = mesh.skeleton.bones.indexOf(parent)
  const { skinIndex, skinWeight } = mesh.geometry.attributes
  giveSkin(mesh, parent, bone, new Matrix4().makeScale(scale, scale, scale), (x, y, z, i) => {
    let own = 0
    for (let c = 0; c < 4; c++) if (skinIndex!.getComponent(i, c) === held) own += skinWeight!.getComponent(i, c)
    return own > 0 ? own * share(x, y, z) : 0
  })
}

/** Give `mesh` one more bone, with the `share` of each vertex that goes with it. `to`: from the parent's axes to those of `share`. */
function giveSkin(mesh: SkinnedMesh, parent: Bone, bone: Bone, to: Matrix4, share: (x: number, y: number, z: number, i: number) => number): void {
  const { skeleton, geometry } = mesh
  const held = skeleton.bones.indexOf(parent)
  if (held < 0) return
  const index = own(geometry.getAttribute('skinIndex') as BufferAttribute, Uint16Array)
  const weight = own(geometry.getAttribute('skinWeight') as BufferAttribute, Float32Array)
  const position = geometry.getAttribute('position')
  const place = new Matrix4().multiplyMatrices(to, skeleton.boneInverses[held]!).multiply(mesh.bindMatrix)
  const v = new Vector3()
  const slot = skeleton.bones.length
  for (let i = 0; i < position.count; i++) {
    v.fromBufferAttribute(position, i).applyMatrix4(place)
    const goes = share(v.x, v.y, v.z, i)
    if (goes > 0) handOver(index, weight, i, slot, goes)
  }
  geometry.setAttribute('skinIndex', index)
  geometry.setAttribute('skinWeight', weight)
  skeleton.bones.push(bone)
  skeleton.boneInverses.push(new Matrix4().copy(bone.matrix).invert().multiply(skeleton.boneInverses[held]!))
  // (the skeleton's own table of matrices is as long as it had bones)
  skeleton.init()
}

/** The attribute as an array of its own of the wanted kind: files pack it in bytes, or among others. */
function own(a: BufferAttribute, Kind: typeof Uint16Array | typeof Float32Array): BufferAttribute {
  if (a.array instanceof Kind && !a.normalized && !(a as { isInterleavedBufferAttribute?: boolean }).isInterleavedBufferAttribute) return a
  const values = new Kind(a.count * 4)
  for (let i = 0; i < a.count; i++) for (let c = 0; c < 4; c++) values[i * 4 + c] = a.getComponent(i, c)
  return new BufferAttribute(values, 4)
}

/** The parts of a character cloned from the one that has them (their bones by name). */
export function hangingOf(body: Object3D, parts: readonly Hanging[]): Hanging[] {
  return parts.flatMap((p) => {
    const object = body.getObjectByName(p.object.name)
    return object ? [{ ...p, object }] : []
  })
}

/** Something worn (`accessory`, already on its bone) that tilts about its middle by up to `most` degrees. */
export function hangingWear(accessory: Object3D, reach: number, most: number): Hanging {
  accessory.parent!.updateWorldMatrix(true, false)
  const down = accessory.getWorldPosition(new Vector3())
  down.y -= reach
  const tip = accessory.parent!.worldToLocal(down).sub(accessory.position)
  return { object: accessory, tip, freq: WEAR_FREQ, damp: WEAR_DAMP, most }
}
const WEAR_FREQ = 2.6
const WEAR_DAMP = 0.35

/** Bends no further than `most`, the more gently the closer to it. */
export const softLimit = (angle: number, most: number): number => (most > 0 ? most * Math.tanh(angle / most) : 0)
