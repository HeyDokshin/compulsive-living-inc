/**
 * What the cases are built of (pure, tested in tests/plugins/museum/forms.test.ts): bars with their edges taken off, panes,
 * and beds — a ground with its own ups and downs. All that has one material goes into one geometry.
 */
export type P3 = readonly [number, number, number]
export type Rgb = readonly [number, number, number]

const hash = (x: number, z: number) => {
  const v = Math.sin(x * 127.1 + z * 311.7) * 43758.5453
  return v - Math.floor(v)
}
const ease = (t: number) => t * t * (3 - 2 * t)
/** Soft bumps, 0…1. */
export function bumps(x: number, z: number): number {
  const [ix, iz] = [Math.floor(x), Math.floor(z)]
  const [fx, fz] = [ease(x - ix), ease(z - iz)]
  const near = hash(ix, iz) + (hash(ix + 1, iz) - hash(ix, iz)) * fx
  const far = hash(ix, iz + 1) + (hash(ix + 1, iz + 1) - hash(ix, iz + 1)) * fx
  return near + (far - near) * fz
}

/** A box of the world: a tank's water, the inside of a case. */
export interface Box {
  x0: number
  y0: number
  z0: number
  x1: number
  y1: number
  z1: number
}

export class Forms {
  readonly position: number[] = []
  readonly normal: number[] = []
  readonly uv: number[] = []
  readonly color: number[] = []
  /** The box each corner belongs to (six numbers a corner), for a shader that looks through it. */
  readonly box: number[] = []
  readonly index: number[] = []

  get empty(): boolean {
    return !this.index.length
  }

  private corner(p: P3, n: P3, u: number, v: number, c: Rgb, box?: Box): number {
    this.position.push(...p)
    this.normal.push(...n)
    this.uv.push(u, v)
    this.color.push(...c)
    if (box) this.box.push(box.x0, box.y0, box.z0, box.x1, box.y1, box.z1)
    return this.position.length / 3 - 1
  }

  /** Four corners, counterclockwise as seen from its front; `grain`: the axis its picture runs along (else its first side). */
  quad(a: P3, b: P3, c: P3, d: P3, color: Rgb | readonly [Rgb, Rgb, Rgb, Rgb], box?: Box, grain?: number): void {
    const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const
    const f = [d[0] - a[0], d[1] - a[1], d[2] - a[2]] as const
    const n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]] as const
    const l = Math.hypot(...n) || 1
    const normal: P3 = [n[0] / l, n[1] / l, n[2] / l]
    const [w, h] = [Math.hypot(...e), Math.hypot(...f)]
    const turned = grain !== undefined && Math.abs(f[grain]!) > Math.abs(e[grain]!)
    const of = (i: number) => (typeof color[0] === 'number' ? (color as Rgb) : (color as readonly Rgb[])[i]!)
    const i = this.corner(a, normal, 0, 0, of(0), box)
    this.corner(b, normal, turned ? 0 : w, turned ? w : 0, of(1), box)
    this.corner(c, normal, turned ? h : w, turned ? w : h, of(2), box)
    this.corner(d, normal, turned ? h : 0, turned ? 0 : h, of(3), box)
    this.index.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }

  /** A bar between two corners of a box, its edges taken off by `edge`, its grain along it. */
  bar({ x0, y0, z0, x1, y1, z1 }: Box, color: Rgb, edge = 0.012): void {
    const e = Math.min(edge, (x1 - x0) / 3, (y1 - y0) / 3, (z1 - z0) / 3)
    const lo: P3 = [x0, y0, z0]
    const hi: P3 = [x1, y1, z1]
    const grain = x1 - x0 >= Math.max(y1 - y0, z1 - z0) ? 0 : y1 - y0 >= z1 - z0 ? 1 : 2
    // (an axis, a side of it: its face, drawn in from the edges)
    const at = (axis: number, side: number, u: number, v: number): P3 => {
      const p = [0, 0, 0]
      p[axis] = side ? hi[axis]! : lo[axis]!
      const [a, b] = [(axis + 1) % 3, (axis + 2) % 3]
      p[a] = u ? hi[a]! - e : lo[a]! + e
      p[b] = v ? hi[b]! - e : lo[b]! + e
      return p as unknown as P3
    }
    for (let axis = 0; axis < 3; axis++)
      for (const side of [0, 1]) {
        const q = [at(axis, side, 0, 0), at(axis, side, 1, 0), at(axis, side, 1, 1), at(axis, side, 0, 1)] as const
        if (side) this.quad(q[0], q[1], q[2], q[3], color, undefined, grain)
        else this.quad(q[0], q[3], q[2], q[1], color, undefined, grain)
      }
    // the taken-off edges: between two faces that meet
    for (let axis = 0; axis < 3; axis++) {
      const [a, b] = [(axis + 1) % 3, (axis + 2) % 3]
      for (const sa of [0, 1])
        for (const sb of [0, 1]) {
          const p = (end: number, onA: boolean): P3 => {
            const r = [0, 0, 0]
            r[axis] = end ? hi[axis]! - e : lo[axis]! + e
            r[a] = (sa ? hi[a]! : lo[a]!) + (onA ? 0 : sa ? -e : e)
            r[b] = (sb ? hi[b]! : lo[b]!) + (onA ? (sb ? -e : e) : 0)
            return r as unknown as P3
          }
          const q = [p(0, true), p(1, true), p(1, false), p(0, false)] as const
          if (sa === sb) this.quad(q[0], q[3], q[2], q[1], color, undefined, grain)
          else this.quad(q[0], q[1], q[2], q[3], color, undefined, grain)
        }
    }
  }

  /** A ground over x0…x1, z0…z1: `height` tells how high it lies, `tone` its colour; its picture runs on over the world. */
  ground(box: Box, step: number, height: (x: number, z: number) => number, tone: (x: number, z: number, y: number) => Rgb): void {
    const nx = Math.max(1, Math.round((box.x1 - box.x0) / step))
    const nz = Math.max(1, Math.round((box.z1 - box.z0) / step))
    const first = this.position.length / 3
    const d = step * 0.5
    for (let j = 0; j <= nz; j++)
      for (let i = 0; i <= nx; i++) {
        const x = box.x0 + ((box.x1 - box.x0) * i) / nx
        const z = box.z0 + ((box.z1 - box.z0) * j) / nz
        const y = height(x, z)
        const sx = (height(x - d, z) - height(x + d, z)) / (2 * d)
        const sz = (height(x, z - d) - height(x, z + d)) / (2 * d)
        const l = Math.hypot(sx, 1, sz)
        this.corner([x, y, z], [sx / l, 1 / l, sz / l], x, z, tone(x, z, y), box)
        if (i < nx && j < nz) {
          const k = first + j * (nx + 1) + i
          this.index.push(k, k + nx + 1, k + 1, k + 1, k + nx + 1, k + nx + 2)
        }
      }
  }

  /** The sides and the top of a box, looking out. */
  shell(box: Box, side: Rgb, top: Rgb): void {
    const { x0, y0, z0, x1, y1, z1 } = box
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], side, box)
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], side, box)
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], side, box)
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], side, box)
    this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], top, box)
  }
}
