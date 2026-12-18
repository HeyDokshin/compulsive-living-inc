/** What stands on the ground under the pointer: things and people, as boxes (pure). */
import type { Entity } from '../types'
import type { Curvature, Vec3 } from './pick'

export interface Box3D {
  x0: number
  y0: number
  z0: number
  x1: number
  y1: number
  z1: number
}

export interface ThingHit {
  entity: Entity
  /** The cell of it that is meant: where it stands; of a big one, the nearest on its edge. */
  x: number
  z: number
}

export interface ThingQuery {
  /** Nothing further along the ray than this (the ground met there). */
  within: number
  curve?: Curvature
  /** The space a thing takes; false: it lies flat, the ground under it is what one points at. */
  boxOf(e: Entity, out: Box3D): boolean
  /** Draw the box in to what is really seen (asked only of what the ray meets: it may take a moment). */
  fit?(e: Entity, box: Box3D): void
  /** Is it of any use to point at (asked only of what the ray meets)? */
  wants(hit: ThingHit): boolean
}

/** Distance along the ray to the box (0 from inside it), or Infinity. */
export function rayBox(o: Vec3, d: Vec3, b: Readonly<Box3D>): number {
  let near = 0
  let far = Infinity
  for (let axis = 0; axis < 3; axis++) {
    const from = axis === 0 ? o.x : axis === 1 ? o.y : o.z
    const dir = axis === 0 ? d.x : axis === 1 ? d.y : d.z
    const lo = axis === 0 ? b.x0 : axis === 1 ? b.y0 : b.z0
    const hi = axis === 0 ? b.x1 : axis === 1 ? b.y1 : b.z1
    if (Math.abs(dir) < 1e-9) {
      if (from < lo || from > hi) return Infinity
      continue
    }
    const a = (lo - from) / dir
    const c = (hi - from) / dir
    near = Math.max(near, Math.min(a, c))
    far = Math.min(far, Math.max(a, c))
    if (near > far) return Infinity
  }
  return near
}

const box: Box3D = { x0: 0, y0: 0, z0: 0, x1: 0, y1: 0, z1: 0 }
const origin: Vec3 = { x: 0, y: 0, z: 0 }

/** The nearest thing the ray meets that is of use. The curve of the world lowers each as a whole, where it stands. */
export function pickThing(entities: Iterable<Entity>, o: Vec3, d: Vec3, q: ThingQuery): ThingHit | null {
  let best: ThingHit | null = null
  let within = q.within
  for (const e of entities) {
    const t = e.transform
    if (!t || !q.boxOf(e, box)) continue
    origin.x = o.x
    origin.y = o.y
    origin.z = o.z
    if (q.curve && q.curve.k > 0) {
      const away = (t.x - q.curve.center.x) * q.curve.forward.x + (t.z - q.curve.center.z) * q.curve.forward.z
      origin.y += q.curve.k * away * away
    }
    let at = rayBox(origin, d, box)
    if (at >= within) continue
    if (q.fit) {
      q.fit(e, box)
      at = rayBox(origin, d, box)
      if (at >= within) continue
    }
    const hit = cellOf(e, o.x + d.x * at, o.z + d.z * at)
    if (!q.wants(hit)) continue
    best = hit
    within = at
  }
  return best
}

/** The cell of a thing that a point on it means: a big one is walked up to from its edge, not its middle. */
function cellOf(entity: Entity, px: number, pz: number): ThingHit {
  const t = entity.transform!
  const w = entity.blocker?.w ?? 1
  const d = entity.blocker?.d ?? 1
  if (w <= 1 && d <= 1) return { entity, x: Math.floor(t.x), z: Math.floor(t.z) }
  const x0 = Math.floor(t.x - w / 2 + 0.001)
  const z0 = Math.floor(t.z - d / 2 + 0.001)
  const x1 = x0 + Math.ceil(w) - 1
  const z1 = z0 + Math.ceil(d) - 1
  let x = Math.max(x0, Math.min(x1, Math.floor(px)))
  let z = Math.max(z0, Math.min(z1, Math.floor(pz)))
  const toX = Math.min(x - x0, x1 - x)
  const toZ = Math.min(z - z0, z1 - z)
  if (toX > 0 && toZ > 0) {
    if (toX < toZ) x = x - x0 < x1 - x ? x0 : x1
    else z = z - z0 < z1 - z ? z0 : z1
  }
  return { entity, x, z }
}
