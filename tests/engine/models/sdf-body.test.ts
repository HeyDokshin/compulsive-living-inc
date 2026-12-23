import { describe, expect, it } from 'vitest'
import { buildSdfGeometry, sdfToVoxelModel, type SdfDef } from '../../../src/engine/models/sdfBody'

describe('SDF plush body builder (sdfBody)', () => {
  const palette = { s: '#ffdcc4', h: '#7a4a38', n: '#f0b89e', t: '#7cb8e8' }

  it('produces a closed, watertight smooth ellipsoid with unit outward normals', () => {
    const def: SdfDef = {
      res: 2,
      shapes: [{ kind: 'ellipsoid', key: 's', at: [4, 3, 3.5], r: [3.4, 3.0, 3.1] }],
    }
    const geo = buildSdfGeometry(def, palette, [4, 0, 3.5])
    const verts = geo.position.length / 3
    expect(verts).toBeGreaterThan(80)
    expect(geo.index.length % 3).toBe(0)
    expect(geo.index.length / 3).toBeLessThan(1800)

    // Every undirected edge is shared by exactly 2 triangles (watertight, zero holes).
    const edges = new Map<string, number>()
    for (let i = 0; i < geo.index.length; i += 3) {
      const a = geo.index[i]!
      const b = geo.index[i + 1]!
      const c = geo.index[i + 2]!
      for (const [u, v] of [
        [a, b],
        [b, c],
        [c, a],
      ] as const) {
        const key = u < v ? `${u},${v}` : `${v},${u}`
        edges.set(key, (edges.get(key) ?? 0) + 1)
      }
    }
    for (const count of edges.values()) expect(count).toBe(2)

    // Normals are unit length and point outward from the ellipsoid center (0, 3, 0).
    for (let v = 0; v < verts; v++) {
      const nx = geo.normal[v * 3]!
      const ny = geo.normal[v * 3 + 1]!
      const nz = geo.normal[v * 3 + 2]!
      expect(Math.hypot(nx, ny, nz)).toBeCloseTo(1, 4)
      const dx = geo.position[v * 3]!
      const dy = geo.position[v * 3 + 1]! - 3
      const dz = geo.position[v * 3 + 2]!
      expect(nx * dx + ny * dy + nz * dz).toBeGreaterThan(0)
    }
  })

  it('blends primitives with smooth-min and assigns color zones per primitive key', () => {
    const def: SdfDef = {
      res: 2,
      shapes: [
        { kind: 'ellipsoid', key: 's', at: [4, 3, 3.5], r: [3.2, 2.8, 2.9] },
        { kind: 'ellipsoid', key: 'h', at: [4, 5.2, 3.2], r: [3.6, 2.4, 3.3], k: 0.7 },
        { kind: 'capsule', key: 'n', a: [4, 2.4, 6.2], b: [4, 2.4, 6.7], r: 0.42, k: 0.3 },
      ],
    }
    const geo = buildSdfGeometry(def, palette, [4, 0, 3.5])
    const seen = new Set(geo.colorIndex)
    // 's' = 1, 'h' = 2, 'n' = 3
    expect(seen.has(1)).toBe(true)
    expect(seen.has(2)).toBe(true)
    expect(seen.has(3)).toBe(true)
  })

  it('supports cones, rotated rounded boxes, and smooth subtraction', () => {
    const def: SdfDef = {
      res: 2,
      shapes: [
        { kind: 'box', key: 't', at: [0, 2, 0], r: [2, 2, 1.5], round: 0.6, rot: [0, 15, 0] },
        { kind: 'cone', key: 'h', a: [0, 4, 0], b: [0, 6.5, 0], ra: 1.2, rb: 0.25, k: 0.4 },
        { kind: 'ellipsoid', key: 's', op: 'sub', at: [0, 2, 1.8], r: [0.8, 0.8, 0.8], k: 0.2 },
      ],
    }
    const geo = buildSdfGeometry(def, palette, [0, 0, 0])
    expect(geo.position.length / 3).toBeGreaterThan(60)
    // the cone: its tip is the top
    expect(geo.max[1]).toBeGreaterThan(6)
    const [box, cone, bite] = def.shapes
    const built = (shapes: SdfDef['shapes']) => buildSdfGeometry({ res: 2, shapes }, palette, [0, 0, 0])
    expect(built([box!]).max[1]).toBeLessThan(5)
    // the turn: a box turned about the upright axis reaches further sideways than one that stands square
    const square = built([{ ...box!, rot: [0, 0, 0] } as SdfDef['shapes'][number], cone!, bite!])
    expect(geo.max[0]).toBeGreaterThan(square.max[0] + 0.1)
    // the bite: no surface is left in the middle of the ball taken out of the front, and there was one without it
    const near = (g: typeof geo) => {
      let n = 0
      for (let i = 0; i < g.position.length; i += 3) if (Math.hypot(g.position[i]!, g.position[i + 1]! - 2, g.position[i + 2]! - 1.8) < 0.4) n++
      return n
    }
    expect(near(built([box!, cone!]))).toBeGreaterThan(0)
    expect(near(geo)).toBe(0)
  })

  it('auto-voxelizes pure SDF definitions for icon and low-spec fallbacks', () => {
    const def: SdfDef = {
      shapes: [
        { kind: 'ellipsoid', key: 't', at: [3, 2, 2], r: [2.5, 1.8, 1.8] },
        { kind: 'ellipsoid', key: 'n', at: [3, 2, 3.85], r: [0.5, 0.5, 0.5], k: 0.15 },
      ],
    }
    const vm = sdfToVoxelModel(def, palette)
    expect(vm.size[0]).toBeGreaterThanOrEqual(5)
    expect(vm.colors[1]).toBe(palette.s)
    expect(vm.colors[4]).toBe(palette.t)
    const filled = vm.voxels.filter((v) => v > 0).length
    expect(filled).toBeGreaterThan(20)
  })
})
