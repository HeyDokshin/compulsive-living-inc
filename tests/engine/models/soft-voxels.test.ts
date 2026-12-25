import { describe, expect, it } from 'vitest'
import { cornerOf } from '../../../src/engine/models/softCorners'
import { buildSoftVoxels } from '../../../src/engine/models/softVoxels'
import type { GeometryData, VoxelModel } from '../../../src/engine/models/voxelModel'

const model = (size: [number, number, number], filled: (x: number, y: number, z: number) => number): VoxelModel => {
  const voxels = new Uint8Array(size[0] * size[1] * size[2])
  for (let y = 0; y < size[1]; y++)
    for (let z = 0; z < size[2]; z++) for (let x = 0; x < size[0]; x++) voxels[x + z * size[0] + y * size[0] * size[2]] = filled(x, y, z)
  return { size, voxels, colors: ['#000000', '#ff0000', '#00ff00'] }
}
const at = (g: GeometryData, i: number) => [g.position[i * 3]!, g.position[i * 3 + 1]!, g.position[i * 3 + 2]!] as const
const triangles = (g: GeometryData) =>
  Array.from({ length: g.index.length / 3 }, (_, t) => [g.index[t * 3]!, g.index[t * 3 + 1]!, g.index[t * 3 + 2]!] as const)
const cross = (g: GeometryData, [a, b, c]: readonly [number, number, number]) => {
  const [p, q, s] = [at(g, a), at(g, b), at(g, c)]
  const e = [q[0] - p[0], q[1] - p[1], q[2] - p[2]] as const
  const f = [s[0] - p[0], s[1] - p[1], s[2] - p[2]] as const
  return [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]] as const
}
const volume = (g: GeometryData) => triangles(g).reduce((v, t) => v + at(g, t[0]).reduce((s, x, k) => s + x * cross(g, t)[k]!, 0) / 6, 0)
/** Edges without a twin running the other way (a long edge is as good as the short ones along it): holes. */
const open = (g: GeometryData) => {
  const count = new Map<string, number>()
  const points = new Map<string, readonly [number, number, number]>()
  const key = (p: readonly number[]) => p.map((x) => Math.round(x * 1e4)).join()
  for (let i = 0; i < g.position.length / 3; i++) points.set(key(at(g, i)), at(g, i))
  // on lines along an axis only: that is where flat pieces of different lengths meet
  const lines = new Map<string, number[]>()
  const line = (p: readonly number[], axis: number) => `${axis}:${key([p[(axis + 1) % 3]!, p[(axis + 2) % 3]!])}`
  for (const p of points.values()) for (let axis = 0; axis < 3; axis++) lines.set(line(p, axis), [...(lines.get(line(p, axis)) ?? []), p[axis]!])
  const add = (p: readonly number[], q: readonly number[]) => {
    const [a, b] = [key(p), key(q)]
    if (a === b) return
    const [name, sign] = a < b ? [`${a}|${b}`, 1] : [`${b}|${a}`, -1]
    count.set(name, (count.get(name) ?? 0) + sign)
  }
  for (const t of triangles(g))
    for (let k = 0; k < 3; k++) {
      const [p, q] = [at(g, t[k]!), at(g, t[(k + 1) % 3]!)]
      const axis = [0, 1, 2].find((d) => [1, 2].every((o) => Math.abs(p[(d + o) % 3]! - q[(d + o) % 3]!) < 1e-9))
      if (axis === undefined) {
        add(p, q)
        continue
      }
      const [lo, hi] = [Math.min(p[axis]!, q[axis]!), Math.max(p[axis]!, q[axis]!)]
      const stops = [...new Set(lines.get(line(p, axis))!.filter((x) => x > lo - 1e-9 && x < hi + 1e-9))].sort(
        (x, y) => (x - y) * Math.sign(q[axis]! - p[axis]!),
      )
      for (let i = 1; i < stops.length; i++) add(Object.assign([...p], { [axis]: stops[i - 1] }), Object.assign([...p], { [axis]: stops[i] }))
    }
  return [...count].filter(([, n]) => n !== 0)
}

/** Every way to fill the eight voxels of a 2 × 2 × 2 cube. */
const CUBES = Array.from({ length: 256 }, (_, bits) => model([2, 2, 2], (x, y, z) => (bits >> (x + 2 * y + 4 * z)) & 1))
let seed = 7
const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
const HEAPS = [0.2, 0.5, 0.8].map((share) => model([7, 6, 8], () => (random() < share ? 1 + Math.floor(random() * 2) : 0)))

describe('soft-edged voxels', () => {
  it('close every solid: no slit anywhere, however its voxels meet', () => {
    for (const m of [...CUBES.slice(1), ...HEAPS]) expect(open(buildSoftVoxels(m, [0, 0, 0], 0.4))).toEqual([])
  })

  it('wind every triangle along its normals, outwards, and fill the voxels but for what is rounded off', () => {
    for (const m of [...CUBES.slice(1), ...HEAPS]) {
      const g = buildSoftVoxels(m, [0, 0, 0], 0.3)
      const filled = m.voxels.filter(Boolean).length
      expect(volume(g)).toBeLessThanOrEqual(filled + 1e-6)
      expect(volume(g)).toBeGreaterThan(filled * 0.7)
      for (const t of triangles(g)) {
        const n = cross(g, t)
        for (const i of t) expect(n[0] * g.normal[i * 3]! + n[1] * g.normal[i * 3 + 1]! + n[2] * g.normal[i * 3 + 2]!).toBeGreaterThan(-1e-6)
      }
    }
  })

  it('draw a wall of two colours as one plane: nothing dips where the colours meet', () => {
    const wall = model([8, 8, 2], (_x, y) => 1 + (y % 2))
    const g = buildSoftVoxels(wall, [0, 0, 0], 0.4)
    const front = Array.from({ length: g.normal.length / 3 }, (_, i) => i).filter((i) => g.normal[i * 3 + 2]! > 0.999)
    expect(front.length).toBeGreaterThan(8)
    for (const i of front) expect(at(g, i)[2]).toBe(2)
    // and seen from the front no point of it lies deeper but at its outline
    for (let i = 0; i < g.position.length / 3; i++) {
      const [x, y, z] = at(g, i)
      if (x > 0.5 && x < 7.5 && y > 0.5 && y < 7.5) expect([0, 2]).toContain(z)
    }
  })

  it('rounds a cube at its twelve edges and eight corners, and nothing past its bounds', () => {
    const g = buildSoftVoxels(
      model([3, 3, 3], () => 1),
      [1.5, 0, 1.5],
      0.4,
    )
    for (let i = 0; i < g.position.length / 3; i++) {
      const [x, y, z] = at(g, i)
      expect(Math.max(Math.abs(x), Math.abs(y - 1.5), Math.abs(z))).toBeLessThanOrEqual(1.5 + 1e-9)
    }
    expect(triangles(g)).toHaveLength(6 * 2 + 12 * 4 + 8 * 4)
  })

  it('takes the colour of the voxel a rounded edge belongs to', () => {
    const g = buildSoftVoxels(
      model([4, 1, 1], (x) => (x < 2 ? 1 : 2)),
      [0, 0, 0],
      0.3,
    )
    for (let i = 0; i < g.position.length / 3; i++) expect(g.colorIndex[i] === 1 ? at(g, i)[0] <= 2 : at(g, i)[0] >= 2).toBe(true)
  })

  it('marks where two pieces meet flush, and only there', () => {
    const g = buildSoftVoxels(
      model([6, 1, 4], (x) => (x < 3 ? 1 : 2)),
      [0, 0, 0],
      0.3,
      16,
      true,
    )
    expect(g.seam).toHaveLength(g.position.length / 3)
    g.seam!.forEach((s, i) => expect(s, at(g, i).join()).toBe(at(g, i)[0] === 3 ? 1 : 0))
    expect(open(g)).toEqual([])
    expect(
      buildSoftVoxels(
        model([6, 1, 4], () => 1),
        [0, 0, 0],
        0.3,
        16,
        true,
      ).seam!.every((s) => s === 0),
    ).toBe(true)
  })

  it('laps flat pieces and edges over each other when asked, and moves nothing else', () => {
    // an L: long pieces beside short ones
    const shape = model([9, 5, 2], (x, y) => (x < 2 || y < 2 ? 1 : 0))
    const tight = buildSoftVoxels(shape, [0, 0, 0], 0.3)
    const lapped = buildSoftVoxels(shape, [0, 0, 0], 0.3, Infinity, false, 0.02)
    expect(lapped.index).toEqual(tight.index)
    expect(lapped.normal).toEqual(tight.normal)
    let moved = 0
    tight.position.forEach((v, i) => {
      const by = Math.abs(lapped.position[i]! - v)
      expect(by).toBeLessThan(0.02 + 1e-9)
      // never out of its own plane
      if (by > 0) (moved++, expect(Math.abs(tight.normal[i]!)).toBeLessThan(1e-9))
    })
    expect(moved).toBeGreaterThan(0)
  })

  it('works each corner out once', () => {
    expect(cornerOf(1)).toBe(cornerOf(1))
    expect(cornerOf(0).kind).toBe('pass')
    expect(cornerOf(0b1111).kind).toBe('pass')
    expect(cornerOf(0b10001).kind).toBe('edge')
    expect(cornerOf(1).kind).toBe('patch')
  })
})
