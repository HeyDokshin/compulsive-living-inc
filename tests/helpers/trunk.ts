/** How deep a hand is in the trunk: by the skin itself, not by slices of it, so that a hand before the chest and over a round belly is not in it. */
import { Triangle, Vector3 } from 'three'
import { handOf, type Actor } from './cast'

interface Trunk {
  corners: readonly number[]
  /** Its faces, by the places of their corners among those. */
  faces: readonly number[]
}
const trunks = new WeakMap<Actor, Trunk>()

/** The body with its coat and what hangs on it; aprons and hems, which give way, are no part of it. */
function trunkOf(a: Actor): Trunk {
  let trunk = trunks.get(a)
  if (!trunk) {
    const corners = a.corners((b) => /^spine(00[123])?$/.test(b))
    const place = new Map(corners.map((corner, i) => [corner, i]))
    const index = a.skin.geometry.index!
    const faces: number[] = []
    for (let i = 0; i < index.count; i += 3) {
      const face = [0, 1, 2].map((k) => place.get(index.getX(i + k)))
      if (face.every((corner) => corner !== undefined)) faces.push(...(face as number[]))
    }
    trunks.set(a, (trunk = { corners, faces }))
  }
  return trunk
}

/** How much of all there is to see from `p` the skin shuts off (1: `p` is inside, 0: outside; the holes for neck and arms take a little of it). */
function shut(p: Vector3, at: Float64Array, faces: readonly number[]): number {
  let sum = 0
  for (let f = 0; f < faces.length; f += 3) {
    const [i, j, k] = [faces[f]! * 3, faces[f + 1]! * 3, faces[f + 2]! * 3]
    const [ax, ay, az] = [at[i]! - p.x, at[i + 1]! - p.y, at[i + 2]! - p.z]
    const [bx, by, bz] = [at[j]! - p.x, at[j + 1]! - p.y, at[j + 2]! - p.z]
    const [cx, cy, cz] = [at[k]! - p.x, at[k + 1]! - p.y, at[k + 2]! - p.z]
    const [a, b, c] = [Math.sqrt(ax * ax + ay * ay + az * az), Math.sqrt(bx * bx + by * by + bz * bz), Math.sqrt(cx * cx + cy * cy + cz * cz)]
    const turn = ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)
    sum += Math.atan2(turn, a * b * c + (ax * bx + ay * by + az * bz) * c + (bx * cx + by * cy + bz * cz) * a + (cx * ax + cy * ay + cz * az) * b)
  }
  return sum / (Math.PI * 2)
}

/** Whether there is any of the skin (`faces`, whose corners are `at`) before `p` (towards +z): if not, it is not inside, and most hands are told off so. */
export function covered(p: Vector3, at: Float64Array, faces: readonly number[]): boolean {
  for (let f = 0; f < faces.length; f += 3) {
    const [i, j, k] = [faces[f]! * 3, faces[f + 1]! * 3, faces[f + 2]! * 3]
    if (at[i + 2]! < p.z && at[j + 2]! < p.z && at[k + 2]! < p.z) continue
    const [ax, bx, cx] = [at[i]! - p.x, at[j]! - p.x, at[k]! - p.x]
    if ((ax < 0 && bx < 0 && cx < 0) || (ax > 0 && bx > 0 && cx > 0)) continue
    const [ay, by, cy] = [at[i + 1]! - p.y, at[j + 1]! - p.y, at[k + 1]! - p.y]
    const [ab, bc, ca] = [ax * by - ay * bx, bx * cy - by * cx, cx * ay - cy * ax]
    if ((ab >= 0 && bc >= 0 && ca >= 0) || (ab <= 0 && bc <= 0 && ca <= 0)) return true
  }
  return false
}

const [corner, near] = [new Vector3(), new Vector3()]
const face = new Triangle()

/** How deep the deepest corner of either hand is under the skin of the trunk (blocks). */
export function handsInTrunk(a: Actor): number {
  const { corners, faces } = trunkOf(a)
  const at = new Float64Array(corners.length * 3)
  corners.forEach((c, i) => a.skin.localToWorld(a.skin.getVertexPosition(c, corner)).toArray(at, i * 3))
  let deepest = 0
  // (one corner in three: they are a centimetre or two apart)
  for (const p of [...handOf(a, 'R'), ...handOf(a, 'L')].filter((_, i) => i % 3 === 0)) {
    if (!covered(p, at, faces) || shut(p, at, faces) < 0.5) continue
    let gap = Infinity
    for (let f = 0; f < faces.length; f += 3) {
      face.a.fromArray(at, faces[f]! * 3)
      face.b.fromArray(at, faces[f + 1]! * 3)
      face.c.fromArray(at, faces[f + 2]! * 3)
      gap = Math.min(gap, face.closestPointToPoint(p, near).distanceTo(p))
    }
    deepest = Math.max(deepest, gap)
  }
  return deepest
}
