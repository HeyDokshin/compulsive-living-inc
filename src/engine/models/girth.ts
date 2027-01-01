/**
 * A stouter or a slimmer body: the skin of the trunk goes out from the line down its middle, or in to it, most at the
 * belly, less at the chest and the thighs, not at all at the neck, the knees and the arms. No bone moves, so hands, tools
 * and feet are where they were. Worked out once for all who are as stout.
 */
import { Matrix4, Vector3, type BufferGeometry, type InstancedBufferGeometry, type Object3D, type SkinnedMesh } from 'three'
import { smooth } from './motion'
import { halvesOf } from './otherHead'
import { furGeometry } from './skinFur'
import type { Template } from './skinnedTypes'

const ARM = /^(upper_arm|forearm|hand)[LR]$/
/** How much of it there is at the height of each of these bones, from the lowest up. */
const WHERE = [
  { bone: 'shinL', much: 0 },
  { bone: 'thighL', much: 0.8 },
  { bone: 'spine001', much: 1 },
  { bone: 'spine002', much: 0.9 },
  { bone: 'spine003', much: 0.55 },
  { bone: 'spine004', much: 0 },
] as const
/** To the sides it is so much of what it is to the front and the back: a belly comes forward, and hands hang by the hips. */
const ASIDE = 0.55
/** The slope of a belly is measured over so much of its height (the file's units). */
const STEP = 0.01
/** What is further off the middle than this share of the trunk (a tail, a bag, the hem of a coat) goes along with it and is not drawn out. */
const TRUNK = 0.9

/** How much of the girth there is at each height, and the line it goes out from (the file's units). */
export interface Belt {
  z: number
  at(y: number): number
}
export interface Stout extends Belt {
  /** The new shapes by those they stand in for, with the fur on them. */
  shapes: ReadonlyMap<BufferGeometry, { geometry: BufferGeometry; fur: InstancedBufferGeometry | null }>
  /** A thing worn on the trunk, placed for the body as it is made: as much further out and wider as the body is at its height. */
  wear(thing: Object3D): void
}

const skinsOf = (scene: Object3D): SkinnedMesh[] => {
  const out: SkinnedMesh[] = []
  scene.traverse((o) => void ((o as SkinnedMesh).isSkinnedMesh && out.push(o as SkinnedMesh)))
  return out
}

/** Where a bone of the skin is in the bind pose; null: it has none of that name. */
function boneAt({ skeleton, bindMatrixInverse }: SkinnedMesh, name: string): Vector3 | null {
  const i = skeleton.bones.findIndex((b) => b.name === name)
  return i < 0 ? null : new Vector3().setFromMatrixPosition(new Matrix4().copy(skeleton.boneInverses[i]!).invert()).applyMatrix4(bindMatrixInverse)
}

/** Null: a skeleton with other names. */
export function beltOf(skin: SkinnedMesh): Belt | null {
  const knots = WHERE.map(({ bone, much }) => ({ at: boneAt(skin, bone), much }))
  if (knots.some((k, i) => !k.at || (i > 0 && k.at.y <= knots[i - 1]!.at!.y))) return null
  const heights = knots.map((k) => k.at!.y)
  return {
    z: knots[2]!.at!.z,
    at(y) {
      const next = heights.findIndex((h) => h > y)
      if (next <= 0) return 0
      const share = smooth((y - heights[next - 1]!) / (heights[next]! - heights[next - 1]!))
      return knots[next - 1]!.much * (1 - share) + knots[next]!.much * share
    },
  }
}

/** The shapes of a character `girth` times as stout; `cut`: of its body without the head. Null: it has no trunk to be found. */
export function stout(t: Template, girth: number, cut: boolean): Stout | null {
  const skins = skinsOf(t.scene)
  const belt = skins[0] && beltOf(skins[0])
  if (!belt) return null
  const half = cut ? halvesOf(t)?.body : undefined
  const shapes = new Map<BufferGeometry, { geometry: BufferGeometry; fur: InstancedBufferGeometry | null }>()
  for (const [i, skin] of skins.entries()) {
    const from = (i === 0 && half?.geometry) || skin.geometry
    const geometry = widened(from, skin, belt, girth)
    shapes.set(from, {
      geometry,
      fur: from === half?.geometry ? half.fur && furGeometry(geometry) : t.coats?.get(skin.material)?.fur ? furGeometry(geometry) : null,
    })
  }
  return {
    ...belt,
    shapes,
    wear({ position, scale }) {
      const more = (girth - 1) * belt.at(position.y)
      const [wide, deep] = [1 + more * ASIDE, 1 + more]
      position.setX(position.x * wide).setZ(belt.z + (position.z - belt.z) * deep)
      scale.multiply(new Vector3(wide, 1, deep))
    },
  }
}

export function freeStout({ shapes }: Stout): void {
  for (const { geometry, fur } of shapes.values()) {
    geometry.dispose()
    fur?.dispose()
  }
}

function widened(from: BufferGeometry, { skeleton }: SkinnedMesh, belt: Belt, girth: number): BufferGeometry {
  // (all of it anew, though only the places change: who frees a shape frees what it is made of, on the graphics card too)
  const geometry = from.clone()
  const { position, normal, skinIndex, skinWeight } = geometry.attributes
  const arm = skeleton.bones.map((b) => {
    for (let o: Object3D | null = b; o; o = o.parent) if (ARM.test(o.name)) return true
    return false
  })
  const count = position!.count
  const much = new Float32Array(count)
  const far = new Float32Array(count)
  for (let i = 0; i < count; i++) {
    let own = 1
    for (let c = 0; c < 4; c++) if (arm[skinIndex!.getComponent(i, c)]) own -= skinWeight!.getComponent(i, c)
    much[i] = Math.max(0, own) * belt.at(position!.getY(i))
    far[i] = Math.hypot(position!.getX(i), position!.getZ(i) - belt.z)
  }
  const trunk = far.filter((_, i) => much[i]! > 0.5).sort()
  const most = trunk[Math.floor(trunk.length * TRUNK)] ?? 0
  for (let i = 0; i < count; i++) {
    if (much[i] === 0) continue
    const [x, y, z] = [position!.getX(i), position!.getY(i), position!.getZ(i) - belt.z]
    const held = Math.min(1, most / Math.max(1e-6, far[i]!)) * (girth - 1)
    const [wide, deep] = [1 + held * ASIDE * much[i]!, 1 + held * much[i]!]
    position!.setX(i, x * wide)
    position!.setZ(i, belt.z + z * deep)
    if (!normal) continue
    // (a belly that comes out faces up over its middle and down under it)
    const slope = (held * (belt.at(y + STEP) - belt.at(y - STEP))) / (2 * STEP)
    const [nx, nz] = [normal.getX(i) / wide, normal.getZ(i) / deep]
    const ny = normal.getY(i) - (x * ASIDE * nx + z * nz) * slope
    const long = Math.hypot(nx, ny, nz) || 1
    normal.setXYZ(i, nx / long, ny / long, nz / long)
  }
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  return geometry
}
