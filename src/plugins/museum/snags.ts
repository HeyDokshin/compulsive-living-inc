/**
 * What stands in a tank and is hard (pure, tested in tests/plugins/museum/snags.test.ts): rocks, corals, a jar, each cut into
 * layers, so that a fish may swim past the foot of a coral and not through its crown.
 */
import type { Spot } from './swim'

/** One layer of a thing: a bar lying in the water from end to end (`half` its length to either side), so thick, so high. */
export interface Snag extends Spot {
  half: number
  r: number
  y0: number
  y1: number
}

/** Faces of a thing: corners in blocks, three to a triangle. */
interface Faces {
  position: ArrayLike<number>
  index: ArrayLike<number>
}

/** A layer is so high (blocks). */
const LAYER = 0.2

export function snagsOf({ position, index }: Faces, at: { x: number; y: number; z: number; rotY?: number; scale?: number }): Snag[] {
  const scale = at.scale ?? 1
  const [c, s] = [Math.cos(at.rotY ?? 0), Math.sin(at.rotY ?? 0)]
  const step = LAYER / scale
  /** By the number of the layer: how far it goes along x and z. */
  const layers = new Map<number, [number, number, number, number]>()
  const reach = (n: number, x: number, z: number) => {
    const l = layers.get(n)
    if (!l) return void layers.set(n, [x, x, z, z])
    if (x < l[0]) l[0] = x
    if (x > l[1]) l[1] = x
    if (z < l[2]) l[2] = z
    if (z > l[3]) l[3] = z
  }
  for (let i = 0; i < index.length; i++) {
    // an edge of a triangle, by the piece of it in each layer
    const a = index[i]! * 3
    const b = index[i % 3 === 2 ? i - 2 : i + 1]! * 3
    const [y0, y1] = [position[a + 1]!, position[b + 1]!]
    const [from, to] = [Math.floor(Math.min(y0, y1) / step), Math.floor(Math.max(y0, y1) / step)]
    for (let n = from; n <= to; n++)
      for (const y of [n * step, (n + 1) * step]) {
        const t = y1 === y0 ? 0 : Math.min(1, Math.max(0, (y - y0) / (y1 - y0)))
        reach(n, position[a]! + (position[b]! - position[a]!) * t, position[a + 2]! + (position[b + 2]! - position[a + 2]!) * t)
      }
  }
  return [...layers].map(([n, [x0, x1, z0, z1]]) => {
    const [wide, deep] = [((x1 - x0) / 2) * scale, ((z1 - z0) / 2) * scale]
    const [x, z] = [((x0 + x1) / 2) * scale, ((z0 + z1) / 2) * scale]
    return {
      x: at.x + x * c + z * s,
      z: at.z - x * s + z * c,
      ...(wide >= deep ? { c, s: -s } : { c: s, s: c }),
      half: Math.abs(wide - deep),
      r: Math.min(wide, deep),
      y0: at.y + n * step * scale,
      y1: at.y + (n + 1) * step * scale,
    }
  })
}
