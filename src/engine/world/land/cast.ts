/** A ray against the land as it is drawn: its layers with their soft outlines (pure). */
import type { SurfaceHit, Vec3 } from '../pick'
import { cornerMask, edgeAt, type Edge } from './contour'

/** Samples of the outline across a block's layer of the ray, and the halvings that follow. */
const STEPS = 6
const HALVINGS = 6

const edge: Edge = { d: 0, nx: 0, nz: 0 }

/**
 * Where a ray first meets the land below `height`, within `far`. `solid` says which cells are land;
 * the outline looks at a cell's neighbours too.
 */
export function castLand(o: Vec3, d: Vec3, solid: (x: number, y: number, z: number) => boolean, height: number, far: number): SurfaceHit | null {
  // only between the bottom of the world and its top
  let t = 0
  let end = far
  if (d.y !== 0) {
    const a = (height - o.y) / d.y
    const b = -o.y / d.y
    t = Math.max(0, Math.min(a, b))
    end = Math.min(far, Math.max(a, b))
  } else if (o.y < 0 || o.y >= height) return null
  if (t >= end) return null
  t += 1e-6
  const stepX = Math.sign(d.x)
  const stepY = Math.sign(d.y)
  const stepZ = Math.sign(d.z)
  let x = Math.floor(o.x + d.x * t)
  let y = Math.floor(o.y + d.y * t)
  let z = Math.floor(o.z + d.z * t)
  const at = (c: number, from: number, dir: number, s: number) => (s === 0 ? Infinity : ((s > 0 ? c + 1 : c) - from) / dir)
  let tx = at(x, o.x, d.x, stepX)
  let ty = at(y, o.y, d.y, stepY)
  let tz = at(z, o.z, d.z, stepZ)
  const dtx = stepX ? Math.abs(1 / d.x) : Infinity
  const dty = stepY ? Math.abs(1 / d.y) : Infinity
  const dtz = stepZ ? Math.abs(1 / d.z) : Infinity
  let layer = y
  const here = (cx: number, cz: number) => solid(cx, layer, cz)
  const inside = (s: number): boolean => {
    const px = o.x + d.x * s
    const pz = o.z + d.z * s
    const i = Math.floor(px + 0.5)
    const j = Math.floor(pz + 0.5)
    return edgeAt(cornerMask(here, i, j), px - i, pz - j, edge).d > 0
  }
  /** Came into this cell through its top or bottom. */
  let vertical = true
  while (t < end) {
    const out = Math.min(tx, ty, tz, end)
    layer = y
    let any = false
    for (let k = 0; k < 9 && !any; k++) any = solid(x + (k % 3) - 1, y, z + ((k / 3) | 0) - 1)
    if (any) {
      let before = t
      for (let k = 0; k <= STEPS; k++) {
        const s = k === STEPS ? out : t + 1e-6 + ((out - t) * k) / STEPS
        if (!inside(s)) {
          before = s
          continue
        }
        if (k === 0 && vertical) return { t: s, point: { x: o.x + d.x * s, y: o.y + d.y * s, z: o.z + d.z * s }, normal: { x: 0, y: -stepY || 1, z: 0 } }
        let lo = k === 0 ? t : before
        let hi = s
        for (let n = 0; n < HALVINGS; n++) {
          const m = (lo + hi) / 2
          if (inside(m)) hi = m
          else lo = m
        }
        inside(hi)
        return { t: hi, point: { x: o.x + d.x * hi, y: o.y + d.y * hi, z: o.z + d.z * hi }, normal: { x: edge.nx, y: 0, z: edge.nz } }
      }
    }
    t = out
    vertical = ty <= tx && ty <= tz
    if (vertical) ((y += stepY), (ty += dty))
    else if (tx <= tz) ((x += stepX), (tx += dtx))
    else ((z += stepZ), (tz += dtz))
    if (y < 0 || y >= height) return null
  }
  return null
}
