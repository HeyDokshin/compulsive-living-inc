import type { WaterObstacle } from '@sdk'

type Point = { x: number; z: number }
const cross = (a: Point, b: Point, c: Point) => (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x)

/** The visible stone's cross-section, from its transformed triangle edges.
 * The convex outline keeps a stable contact around uneven rock chips, without
 * extending a boulder-wide ring around a narrow slice near its top. */
export function waterlineObstacle(position: Float32Array, indices: ArrayLike<number>, firstVertex: number, level: number): WaterObstacle | null {
  const points: Point[] = []
  const add = (x: number, z: number) => points.push({ x, z })
  for (let i = 0; i < indices.length; i += 3)
    for (let e = 0; e < 3; e++) {
      const a = (firstVertex + indices[i + e]!) * 3,
        b = (firstVertex + indices[i + ((e + 1) % 3)]!) * 3
      const ay = position[a + 1]! - level,
        by = position[b + 1]! - level
      if (Math.abs(ay) < 1e-6) add(position[a]!, position[a + 2]!)
      if (ay * by < 0) {
        const t = ay / (ay - by)
        add(position[a]! + (position[b]! - position[a]!) * t, position[a + 2]! + (position[b + 2]! - position[a + 2]!) * t)
      }
    }
  if (points.length < 3) return null
  points.sort((a, b) => a.x - b.x || a.z - b.z)
  const chain = (source: Point[]) => {
    const hull: Point[] = []
    for (const p of source) {
      if (hull.length && Math.hypot(p.x - hull.at(-1)!.x, p.z - hull.at(-1)!.z) < 1e-6) continue
      while (hull.length >= 2 && cross(hull[hull.length - 2]!, hull.at(-1)!, p) <= 1e-8) hull.pop()
      hull.push(p)
    }
    hull.pop()
    return hull
  }
  const outline = [...chain(points), ...chain(points.reverse())]
  if (outline.length < 3) return null
  const x = outline.reduce((s, p) => s + p.x, 0) / outline.length
  const z = outline.reduce((s, p) => s + p.z, 0) / outline.length
  const radius = Math.max(...outline.map((p) => Math.hypot(p.x - x, p.z - z)))
  if (radius < 0.025) return null
  return { x, z, radius, low: level - 0.015, high: level + 0.015, outline }
}
