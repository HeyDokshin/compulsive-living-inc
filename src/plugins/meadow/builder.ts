/** What the meadow's shapes are put together from: vertices with a bend and a shade, soft blades and leaves, round stalks. Pure. */
import { leafSheet, stalk, type SheetSpec } from '@sdk'

export interface Shape {
  position: Float32Array
  normal: Float32Array
  bend: Float32Array
  shade: Float32Array
  index: Uint16Array
  /** Where each vertex's blade stands (x, z), in a patch of many. */
  root?: Float32Array
  /**
   * The same in every shape of blades (x, z), and 1 for what the coarse copy of the shape has not got: it
   * sinks into the ground on the way to where that copy takes over.
   */
  foot?: Float32Array
}

/** The shade of what the plugin colours by the plant (petals, seed heads); down to `HEAD − 1` it is so much darker. */
export const HEAD = -1

export class Builder {
  p: number[] = []
  n: number[] = []
  b: number[] = []
  s: number[] = []
  i: number[] = []
  foot: number[] = []
  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, bend: number, shade: number): number {
    const l = Math.hypot(nx, ny, nz) || 1
    this.p.push(x, y, z)
    this.n.push(nx / l, ny / l, nz / l)
    this.b.push(bend)
    this.s.push(shade)
    return this.p.length / 3 - 1
  }
  tri(a: number, b: number, c: number): void {
    this.i.push(a, b, c)
  }
  /** Everything added since the last call stands at (x, z); `extra`: the coarse copy has none of it. */
  stand(x: number, z: number, extra = false): void {
    while (this.foot.length < this.p.length) this.foot.push(x, z, extra ? 1 : 0)
  }
  done(): Shape {
    const shape: Shape = {
      position: Float32Array.from(this.p),
      normal: Float32Array.from(this.n),
      bend: Float32Array.from(this.b),
      shade: Float32Array.from(this.s),
      index: Uint16Array.from(this.i),
    }
    if (this.foot.length) shape.foot = Float32Array.from(this.foot)
    return shape
  }
}

/** A steady 0…1 from integers (shapes are the same every time). */
export function rnd(a: number, b: number): number {
  const n = Math.sin(a * 12.9898 + b * 78.233 + 0.5) * 43758.5453
  return n - Math.floor(n)
}

export interface Surface {
  /** How far its normals turn to the sky (0…1): thin things are lit as the lawn they stand in. */
  soft: number
  /** Its shade at the root and at the end. */
  from: number
  to: number
  /** How much it bends at the root and at the end (0…1); a leaf high on a stalk goes with the stalk. */
  bendFrom?: number
  bendTo?: number
  /** Its middle is this much lighter than its edges (below zero: a dark vein). */
  rib?: number
}

/** A leaf, blade or petal. */
export function leaf(o: Builder, spec: SheetSpec, look: Surface): void {
  const from = look.bendFrom ?? 0
  const to = look.bendTo ?? 1
  leafSheet(
    spec,
    (u, v, x, y, z, nx, ny, nz) =>
      o.vert(
        x,
        y,
        z,
        nx * (1 - look.soft),
        ny * (1 - look.soft) + look.soft,
        nz * (1 - look.soft),
        from + (to - from) * u,
        look.from + (look.to - look.from) * u + (look.rib ?? 0) * (1 - Math.abs(v)) * u * (1 - u) * 4,
      ),
    (a, b, c) => o.tri(a, b, c),
  )
}

/** A round stalk through `points` (x, y, z, radius), bending as `bends` says at each. */
export function stem(
  o: Builder,
  points: ReadonlyArray<readonly [number, number, number, number]>,
  sides: number,
  bends: readonly [number, number],
  shades: readonly [number, number],
  soft = 0.4,
): void {
  stalk(
    points,
    sides,
    (u, _v, x, y, z, nx, _ny, nz) =>
      o.vert(x, y, z, nx * (1 - soft), soft, nz * (1 - soft), bends[0] + (bends[1] - bends[0]) * u, shades[0] + (shades[1] - shades[0]) * u),
    (a, b, c) => o.tri(a, b, c),
  )
}
