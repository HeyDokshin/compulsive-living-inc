/** Where what is neatly laid ends, as it is drawn: along its cells, whatever lies on either side of it. */
import { describe, expect, it } from 'vitest'
import { meshLand } from '../../../src/engine/world/land/landMesher'
import { GRASS, land0, landChunk, SAND } from './landFixtures'

const [BRICK, PLANKS, GRAVEL] = [4, 5, 6]
const laid = new Float32Array([0, 0, 0, 0, 1, 1, 0.6])
const table = {
  kind: new Uint8Array([0, 1, 2, 1, 1, 1, 1]),
  tiles: new Float32Array(168),
  liquid: new Uint8Array([0, 0, 1, 0, 0, 0, 0]),
  laid,
  detailTop: new Int16Array([-1, 1, -1, 3, 4, 5, 6]),
  detailSide: new Int16Array([-1, 1, -1, 3, 4, 5, 6]),
}
const neat = (block: number) => laid[block] === 1

/** The ends of the lines between two materials that `of` picks, triangle by triangle: where their shares are half and half. */
function lines(plan: (x: number, z: number) => number, of: (a: number, b: number) => boolean): Array<[number, number]> {
  const input = landChunk(6, 0, (x, y, z) => (y < 4 ? plan(x, z) : 0), { ...land0, edgeWarp: 0.5 })
  const m = meshLand({ ...input, table }).opaque
  const out: Array<[number, number]> = []
  for (let i = 0; i < m.index.length; i += 3) {
    const v = [m.index[i]!, m.index[i + 1]!, m.index[i + 2]!]
    if (m.bank![v[0]!] || !of(m.detail![v[0]!]!, m.mat2![v[0]! * 2]!)) continue
    for (let s = 0; s < 3; s++) {
      const [p, q] = [v[s]!, v[(s + 1) % 3]!]
      const [a, b] = [m.mat2![p * 2 + 1]! - 0.5, m.mat2![q * 2 + 1]! - 0.5]
      if (a * b > 0 || a === b) continue
      const t = a / (a - b)
      const at = [0, 2].map((c) => m.position[p * 3 + c]! + (m.position[q * 3 + c]! - m.position[p * 3 + c]!) * t) as [number, number]
      if (at.every((c) => c > 1 && c < 15)) out.push(at)
    }
  }
  return out
}

/** How far a point is from the nearest side between a cell that `is` and one that is not. */
function off(plan: (x: number, z: number) => number, is: (block: number) => boolean, x: number, z: number): number {
  let d = 9
  for (let j = Math.floor(z) - 1; j <= Math.floor(z) + 1; j++)
    for (let i = Math.floor(x) - 1; i <= Math.floor(x) + 1; i++) {
      if (is(plan(i, j)) !== is(plan(i + 1, j))) d = Math.min(d, Math.hypot(x - i - 1, Math.max(j - z, 0, z - j - 1)))
      if (is(plan(i, j)) !== is(plan(i, j + 1))) d = Math.min(d, Math.hypot(z - j - 1, Math.max(i - x, 0, x - i - 1)))
    }
  return d
}

describe('what is neatly laid', () => {
  const plans: Record<string, (x: number, z: number) => number> = {
    'a corner of a path': (x, z) => (x >= 4 && x < 6 && z >= 4 && z < 10 ? BRICK : x >= 6 && x < 11 && z >= 8 && z < 10 ? BRICK : GRASS),
    'brick beside planks': (x, z) => (z < 5 || z >= 9 ? GRASS : x >= 4 && x < 8 ? BRICK : x >= 8 && x < 12 ? PLANKS : GRASS),
    'slabs over a border of sand and grass': (x, z) => (x >= 5 && x < 10 && z >= 6 && z < 9 ? BRICK : x < 8 ? GRASS : SAND),
    'slabs beside gravel': (x, z) => (z < 5 || z >= 9 ? GRASS : x >= 4 && x < 8 ? BRICK : x >= 8 && x < 12 ? GRAVEL : GRASS),
    'a single slab': (x, z) => (x === 7 && z === 7 ? BRICK : GRASS),
  }

  it.each(Object.entries(plans))('ends along its cells, square at the corners: %s', (_, plan) => {
    const ends = lines(plan, (a, b) => neat(a) !== neat(b))
    expect(ends.length).toBeGreaterThan(20)
    for (const [x, z] of ends) expect(off(plan, neat, x, z), `${x.toFixed(2)}, ${z.toFixed(2)}`).toBeLessThan(0.02)
    // (and the corners themselves are drawn)
    const corners = [4, 5, 6, 7, 8, 9, 10, 11, 12].flatMap((x) => [4, 5, 6, 7, 8, 9, 10].map((z) => [x, z] as const))
    const turns = corners.filter(([x, z]) => [plan(x, z), plan(x - 1, z), plan(x, z - 1), plan(x - 1, z - 1)].filter(neat).length % 2)
    expect(turns.length).toBeGreaterThan(3)
    for (const [x, z] of turns) expect(Math.min(...ends.map(([a, b]) => Math.hypot(a - x, b - z)))).toBeLessThan(0.02)
  })

  it('meets another laid beside it in one straight line', () => {
    const plan = plans['brick beside planks']!
    const ends = lines(plan, (a, b) => neat(a) && neat(b) && a !== b)
    expect(ends.length).toBeGreaterThan(20)
    for (const [x, z] of ends) if (z > 5 && z < 9) expect(Math.abs(x - 8)).toBeLessThan(0.02)
  })
})
