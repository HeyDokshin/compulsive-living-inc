/** Soft things are made of shapes run together (`sdf`): what comes out is whole, and its colours meet in clean lines. */
import { describe, expect, it } from 'vitest'
import { buildSdfGeometry, type SdfDef } from '../../../src/engine/models/sdfBody'
import { modelsOf } from '../../helpers/models'

/** Pieces of a surface that hang together, and the edges that do not join exactly two triangles. */
function pieces(index: readonly number[], count: number) {
  const parent = Array.from({ length: count }, (_, i) => i)
  const root = (i: number): number => (parent[i] === i ? i : (parent[i] = root(parent[i]!)))
  const edges = new Map<string, number>()
  for (let t = 0; t < index.length; t += 3)
    for (let e = 0; e < 3; e++) {
      const [a, b] = [index[t + e]!, index[t + ((e + 1) % 3)]!]
      parent[root(a)] = root(b)
      const key = a < b ? `${a},${b}` : `${b},${a}`
      edges.set(key, (edges.get(key) ?? 0) + 1)
    }
  return { parts: new Set(index.map(root)).size, open: [...edges.values()].filter((n) => n < 2).length }
}

describe('the surface of soft things', () => {
  it('a ring of wire is one whole ring', () => {
    const def: SdfDef = { res: 6, shapes: [{ kind: 'ring', key: 'g', at: [2, 2, 1], r: 1, wire: 0.12 }] }
    const g = buildSdfGeometry(def, { g: '#c0a060' }, [2, 2, 1])
    expect(pieces(g.index, g.position.length / 3)).toEqual({ parts: 1, open: 0 })
    // the hole is a hole
    for (let i = 0; i < g.position.length; i += 3) expect(Math.hypot(g.position[i]!, g.position[i + 1]!)).toBeGreaterThan(0.75)
  })

  it('round spectacles are drawn whole: no crumbs of a wire thinner than the grid they are cut on', () => {
    const def = modelsOf('worn').find((m) => m.id === 'worn:round_glasses')!
    const g = buildSdfGeometry(def.sdf!, def.palette, [0, 0, 0])
    const { parts, open } = pieces(g.index, g.position.length / 3)
    expect(open).toBe(0)
    expect(parts).toBeLessThanOrEqual(def.sdf!.shapes.length)
  })

  it('two colours meet in a line that runs between the vertices', () => {
    const def: SdfDef = {
      res: 2,
      shapes: [
        { kind: 'ellipsoid', key: 'a', at: [3, 3, 3], r: [3, 3, 3] },
        { kind: 'ellipsoid', key: 'b', at: [3, 5, 3], r: [2.6, 2, 2.6] },
      ],
    }
    const g = buildSdfGeometry(def, { a: '#ffffff', b: '#000000' }, [3, 0, 3])
    const share = g.blend!.share
    expect(share.length).toBe(g.colorIndex.length)
    expect(Math.max(...share)).toBeLessThanOrEqual(0.5)
    expect(share.some((s) => s > 0.05)).toBe(true)
    // …and is a line, not a wash: most of it is one colour or the other
    expect(share.filter((s) => s < 0.01).length).toBeGreaterThan(share.length / 2)
  })
})
