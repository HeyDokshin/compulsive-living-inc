import { describe, expect, it } from 'vitest'
import JSON5 from 'json5'
import { buildSmoothGeometry, softenNormals } from '../../../src/engine/models/smoothMesh'
import { parseLayers } from '../../../src/engine/models/voxelModel'

const cube = parseLayers(
  Array.from({ length: 4 }, () => ['aaaa', 'aaaa', 'aaaa', 'aaab']),
  { a: '#ff0000', b: '#00ff00' },
)
const opts = { subdiv: 3, smooth: 2, iso: 0.42 }

describe('smooth meshes for round characters', () => {
  const g = buildSmoothGeometry(cube, [2, 0, 2], opts)

  it('is a closed surface: every edge joins two triangles', () => {
    const edges = new Map<string, number>()
    for (let t = 0; t < g.index.length; t += 3) {
      for (let e = 0; e < 3; e++) {
        const a = g.index[t + e]!
        const b = g.index[t + ((e + 1) % 3)]!
        const key = a < b ? `${a},${b}` : `${b},${a}`
        edges.set(key, (edges.get(key) ?? 0) + 1)
      }
    }
    expect(g.index.length).toBeGreaterThan(100)
    for (const n of edges.values()) expect(n).toBe(2)
  })

  it('faces outwards, keeps the size and rounds the corners', () => {
    const c = [0, 2, 0]
    for (let t = 0; t < g.index.length; t += 3) {
      const [a, b, d] = [g.index[t]!, g.index[t + 1]!, g.index[t + 2]!].map((i) => [g.position[i * 3]!, g.position[i * 3 + 1]!, g.position[i * 3 + 2]!])
      const u = [b![0]! - a![0]!, b![1]! - a![1]!, b![2]! - a![2]!]
      const w = [d![0]! - a![0]!, d![1]! - a![1]!, d![2]! - a![2]!]
      const n = [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!]
      const out = [a![0]! - c[0]!, a![1]! - c[1]!, a![2]! - c[2]!]
      expect(n[0]! * out[0]! + n[1]! * out[1]! + n[2]! * out[2]!).toBeGreaterThanOrEqual(-1e-6)
    }
    for (let i = 0; i < 3; i++) expect(g.max[i]! - g.min[i]!).toBeGreaterThan(3.4)
    // a corner of the 4³ box is cut off: no vertex near (2, 4, 2)
    let near = Infinity
    for (let i = 0; i < g.position.length; i += 3) near = Math.min(near, Math.hypot(g.position[i]! - 2, g.position[i + 1]! - 4, g.position[i + 2]! - 2))
    expect(near).toBeGreaterThan(0.3)
  })

  it('keeps the painted colors', () => {
    expect(new Set(g.colorIndex)).toEqual(new Set([1, 2]))
  })

  it('keeps thin parts such as ears', () => {
    const ear = parseLayers(
      [
        ['aaa', 'aaa', 'aaa'],
        ['.a.', '...', '...'],
        ['.a.', '...', '...'],
        ['.a.', '...', '...'],
      ],
      { a: '#fff' },
    )
    const e = buildSmoothGeometry(ear, [0, 0, 0], opts)
    expect(e.max[1]).toBeGreaterThan(3)
  })
})

describe('normals of every model shipped', () => {
  it('are never zero: one would turn the whole picture black', () => {
    const files = import.meta.glob<string>('../../../content/**/models.json5', { query: '?raw', import: 'default', eager: true })
    const bad: string[] = []
    let round = 0
    for (const text of Object.values(files))
      for (const m of JSON5.parse(text) as Array<{ id: string; layers?: string[][]; palette: Record<string, string>; round?: typeof opts }>) {
        if (!m.round || !m.layers) continue
        round++
        // as it stands on the island (ModelLibrary: thin parts are kept)
        const { normal } = buildSmoothGeometry(parseLayers(m.layers, m.palette), [0, 0, 0], { ...m.round, keep: 0.62 })
        for (let i = 0; i < normal.length; i += 3) {
          if (Math.abs(Math.hypot(normal[i]!, normal[i + 1]!, normal[i + 2]!) - 1) > 1e-3) {
            bad.push(m.id)
            break
          }
        }
      }
    expect(round).toBeGreaterThan(0)
    expect(bad).toEqual([])
  })
})

describe('soft normals for a crown', () => {
  // two points either side of the middle, both facing straight up
  const data = () => ({ position: [-1, 0, 0, 1, 0, 0], normal: [0, 1, 0, 0, 1, 0] })

  it('leaves normals alone at zero and turns them out of the middle at one', () => {
    const a = data()
    softenNormals(a, 0)
    expect([...a.normal]).toEqual([0, 1, 0, 0, 1, 0])
    const b = data()
    softenNormals(b, 1)
    expect(b.normal[0]).toBeCloseTo(-1)
    expect(b.normal[3]).toBeCloseTo(1)
    expect(b.normal[1]).toBeCloseTo(0)
  })

  it('blends part way and keeps them unit length', () => {
    const c = data()
    softenNormals(c, 0.5)
    expect(c.normal[3]).toBeGreaterThan(0.5)
    expect(c.normal[4]).toBeGreaterThan(0.5)
    for (let i = 0; i < 6; i += 3) expect(Math.hypot(c.normal[i]!, c.normal[i + 1]!, c.normal[i + 2]!)).toBeCloseTo(1)
  })
})
