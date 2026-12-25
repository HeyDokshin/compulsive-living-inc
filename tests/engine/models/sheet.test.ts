import { describe, expect, it } from 'vitest'
import { leafSheet, outlineAt, stalk, type SheetSpec, type SheetVertex } from '../../../src/engine/models/sheet'

const flat: SheetSpec = { x: 0, y: 0, z: 0, yaw: 0, rise: 0, curl: 0, length: 1, width: 0.4, cup: 0, outline: 'leaf', rows: 4, cols: 2 }

function build(make: (vertex: SheetVertex, triangle: (a: number, b: number, c: number) => void) => void) {
  const at: number[][] = []
  const normal: number[][] = []
  const tris: number[][] = []
  make(
    (_u, _v, x, y, z, nx, ny, nz) => (at.push([x, y, z]), normal.push([nx, ny, nz]), at.length - 1),
    (a, b, c) => tris.push([a, b, c]),
  )
  /** Which way each triangle faces, by its corners' order. */
  const faces = tris.map(([a, b, c]) => {
    const [p, q, r] = [at[a!]!, at[b!]!, at[c!]!]
    const e = q.map((v, i) => v - p[i]!)
    const f = r.map((v, i) => v - p[i]!)
    return [e[1]! * f[2]! - e[2]! * f[1]!, e[2]! * f[0]! - e[0]! * f[2]!, e[0]! * f[1]! - e[1]! * f[0]!]
  })
  return { at, normal, tris, faces }
}
const sheet = (s: Partial<SheetSpec>) => build((v, t) => leafSheet({ ...flat, ...s }, v, t))

describe('a leaf', () => {
  it('lying flat faces up, by its normals and by its triangles', () => {
    const { normal, faces, tris } = sheet({})
    for (const n of normal) expect(n[1]).toBeCloseTo(1, 6)
    for (const f of faces) expect(f[1]).toBeGreaterThan(0)
    // two across for each piece, and a fan of two at the point
    expect(tris.length).toBe(3 * 4 + 2)
  })
  it('keeps its length however it curls, and unit normals', () => {
    for (const curl of [-1.4, 0, 1.2]) {
      const { at, normal } = sheet({ rise: 1.2, curl, rows: 12, cols: 1, width: 0.001 })
      let long = 0
      for (let i = 2; i + 1 < at.length; i += 2) long += Math.hypot(...at[i]!.map((v, k) => v - at[i - 2]![k]!))
      expect(long).toBeCloseTo(11 / 12, 2)
      for (const n of normal) expect(Math.hypot(...n)).toBeCloseTo(1, 6)
    }
  })
  it('grows the way it is turned', () => {
    const tip = (yaw: number) => sheet({ yaw }).at.at(-1)!
    expect(tip(0)[0]).toBeCloseTo(1)
    expect(tip(Math.PI / 2)[2]).toBeCloseTo(1)
  })
  it('hollowed, holds its edges over its middle, the normals leaning in', () => {
    const { at, normal } = sheet({ cup: 0.6, rows: 2 })
    // the middle row: an edge, the middle, the other edge
    expect(at[3]![1]).toBeGreaterThan(at[4]![1]!)
    expect(at[3]![1]).toBeCloseTo(at[5]![1]!)
    expect(Math.sign(normal[3]![2]!)).toBe(-Math.sign(at[3]![2]!))
  })
})

describe('outlines', () => {
  it('are at most as wide as the sheet is, pointed where they should be', () => {
    for (const o of ['blade', 'leaf', 'petal', 'heart'] as const)
      for (let u = 0; u <= 1; u += 0.05) {
        expect(outlineAt(o, u), `${o} ${u}`).toBeGreaterThanOrEqual(0)
        expect(outlineAt(o, u), `${o} ${u}`).toBeLessThanOrEqual(1.000001)
      }
    expect(outlineAt('blade', 1)).toBeCloseTo(0)
    expect(outlineAt('leaf', 1)).toBeCloseTo(0)
    expect(outlineAt('petal', 1)).toBeGreaterThan(0.4)
  })
  it('a heart is notched in the middle of its end, a petal hardly', () => {
    const notch = (outline: 'petal' | 'heart') => {
      const row = sheet({ outline, cols: 4 }).at.slice(-5)
      return Math.max(...row.map((p) => p[0]!)) - row[2]![0]!
    }
    expect(notch('heart')).toBeGreaterThan(0.1)
    expect(notch('petal')).toBeLessThan(0.05)
  })
})

describe('a stalk', () => {
  it('is round about its way, upright or lying, and faces out', () => {
    for (const to of [
      [0, 1, 0],
      [1, 0.1, 0],
      [0, 0, 1],
      [0.5, 0.5, -0.7],
    ]) {
      const { at, normal, faces, tris } = build((v, t) =>
        stalk(
          [
            [0, 0, 0, 0.1],
            [to[0]!, to[1]!, to[2]!, 0.1],
          ],
          6,
          v,
          t,
        ),
      )
      const l = Math.hypot(...to)
      for (let i = 0; i < 6; i++) {
        expect(Math.hypot(...at[i]!)).toBeCloseTo(0.1, 6)
        expect(at[i]!.reduce((s, v, k) => s + (v * to[k]!) / l, 0)).toBeCloseTo(0, 6)
      }
      faces.forEach((f, i) =>
        expect(
          f.reduce((s, v, k) => s + v * normal[tris[i]![0]!]![k]!, 0),
          String(to),
        ).toBeGreaterThan(0),
      )
    }
  })
})
