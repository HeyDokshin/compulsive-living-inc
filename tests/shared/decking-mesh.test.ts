/** Boards as triangles: every face looks out, nothing lies outside what was laid, the shade and the snow lie level. */
import { describe, expect, it } from 'vitest'
import { layDecking, type DeckAt, type DeckSizes } from '../../src/shared/decking'
import { CLOSED, deckMesh, deckShade, deckSnow, UNIT } from '../../src/shared/deckingMesh'

const S: DeckSizes = { top: 0.12, thick: 0.06, gap: 0.03, out: 0, uneven: 0.02, beam: 0.09, drop: 0.1, inset: 0.1 }
const F = { chamfer: 0.015, tone: 0.1, under: 0.5, edge: 0.75, nail: 0.2, nailSize: 0.02 }
const cells = new Set(['4,4', '5,4', '6,4', '7,4', '4,5', '5,5', '6,5', '7,5', '4,6', '4,7', '5,8'])
const at: DeckAt = (x, z) => (cells.has(`${x},${z}`) ? { y: 8, look: 'wood' } : undefined)

type Vec = [number, number, number]
const faces = (m: { position: number[]; index: number[] }) => {
  const p = (i: number): Vec => [m.position[i * 3]!, m.position[i * 3 + 1]!, m.position[i * 3 + 2]!]
  const out: Array<{ n: Vec; at: [number, number, number] }> = []
  for (let i = 0; i < m.index.length; i += 3) {
    const [ia, ib, ic] = [m.index[i]!, m.index[i + 1]!, m.index[i + 2]!]
    const [a, b, c] = [p(ia), p(ib), p(ic)]
    const [ux, uy, uz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
    const [vx, vy, vz] = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
    out.push({ n: [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx], at: [ia, ib, ic] })
  }
  return out
}

describe('boards as triangles', () => {
  const laid = layDecking(at, 0, 0, 16, 16, S, () => 3)
  const m = deckMesh(laid, 4, 4, S, F, () => [0.6, 0.4, 0.2])

  it('look out, boards along x and along z', () => {
    expect(new Set(laid.boards.map((b) => b.way))).toEqual(new Set(['x', 'z']))
    for (const { n, at: corners } of faces(m)) {
      expect(Math.hypot(...n)).toBeGreaterThan(1e-6)
      let dot = 0
      for (const i of corners) for (let k = 0; k < 3; k++) dot += n[k]! * m.normal[i * 3 + k]!
      expect(dot).toBeGreaterThan(0)
    }
  })

  it('have all their numbers, and stay over their cells', () => {
    const n = m.position.length / 3
    expect([m.normal.length / 3, m.color.length / 3, m.uv.length / 2, m.rim.length / 4]).toEqual([n, n, n, n])
    for (let i = 0; i < n; i++) {
      const x = m.position[i * 3]! / UNIT + 4
      const z = m.position[i * 3 + 2]! / UNIT + 4
      const near = [-0.03, 0.03].some((dx) => [-0.03, 0.03].some((dz) => cells.has(`${Math.floor(x + dx)},${Math.floor(z + dz)}`)))
      expect(near, `${x},${z}`).toBe(true)
      expect(m.position[i * 3 + 1]! / UNIT).toBeLessThan(8 + S.top + 0.02)
    }
    // an open edge is known from the closed ones
    expect(m.rim.some((r) => r === CLOSED)).toBe(true)
    expect(Math.min(...m.rim.map(Math.abs))).toBeLessThan(0.02)
  })

  it('throw a shade that lies level and is gone a little way out', () => {
    const shade = deckShade(at, 0, 0, 16, 16, 4, 4, 0.5, 0.15, 0.01, (x) => x > 3)
    for (const { n } of faces(shade)) expect(n[1]).toBeGreaterThan(0)
    for (let i = 0; i < shade.position.length / 3; i++) expect([0, 0.5]).toContain(shade.color[i * 4 + 3])
    const snow = deckSnow(at, 0, 0, 16, 16, 4, 4, 0.1, 0.03)
    expect(snow.index).toHaveLength(cells.size * 6)
    for (const { n } of faces(snow)) expect(n[1]).toBeGreaterThan(0)
  })
})
