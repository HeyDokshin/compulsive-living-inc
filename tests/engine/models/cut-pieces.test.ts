/** Pieces cut out of a mesh: nothing is lost, the piece is within its outline, and the holes are closed. */
import { BoxGeometry } from 'three'
import { expect, it } from 'vitest'
import { closeRim, cutPieces, hollow, reveal, thicken, type Piece } from '../../../src/engine/models/cutPieces'

const box = (w: number, h: number, d: number) => {
  const g = new BoxGeometry(w, h, d)
  return {
    index: g.index!.array,
    attributes: { position: { array: g.attributes.position!.array, size: 3 }, normal: { array: g.attributes.normal!.array, size: 3 } },
  }
}
const area = (m: Pick<Piece, 'index'> & { position: ArrayLike<number> }) => {
  let sum = 0
  const at = (i: number) => [0, 1, 2].map((c) => m.position[i * 3 + c]!)
  for (let f = 0; f < m.index.length; f += 3) {
    const [a, b, c] = [at(m.index[f]!), at(m.index[f + 1]!), at(m.index[f + 2]!)]
    const u = b!.map((v, k) => v - a![k]!)
    const v = c!.map((w, k) => w - a![k]!)
    sum += Math.hypot(u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!) / 2
  }
  return sum
}
const of = (p: Piece) => ({ index: p.index, position: p.attributes.position!.array })
const door = {
  outline: [
    [-1, 1],
    [1, 1],
    [1, 4],
    [-1, 4],
  ] as Array<[number, number]>,
  level: false,
  from: 2,
  to: 4,
}

it('takes the wall within a door’s outline and leaves the rest of it, whole', () => {
  const wall = box(10, 10, 6)
  const { piece, rest, restSawn } = cutPieces(wall, door)
  expect(area(of(piece))).toBeCloseTo(6)
  expect(area(of(piece)) + area(of(rest))).toBeCloseTo(area({ index: [...wall.index], position: wall.attributes.position.array }))
  const p = piece.attributes.position!.array
  for (let i = 0; i < p.length; i += 3) {
    expect(Math.abs(p[i]!)).toBeLessThanOrEqual(1 + 1e-6)
    expect(p[i + 2]).toBeCloseTo(3)
  }
  // (sawn all round: 2 + 3 + 2 + 3)
  let round = 0
  const r = rest.attributes.position!.array
  for (let k = 0; k < restSawn.sides.length; k += 2) {
    const [a, b] = [restSawn.sides[k]! * 3, restSawn.sides[k + 1]! * 3]
    round += Math.hypot(r[a]! - r[b]!, r[a + 1]! - r[b + 1]!)
  }
  expect(round).toBeCloseTo(10)
})

it('a leaf has a back and edges, and the opening has sides back to the hollow', () => {
  const { piece, rest, pieceSawn, restSawn } = cutPieces(box(10, 10, 6), door)
  thicken(piece, pieceSawn.sides, 0.5)
  expect(area(of(piece))).toBeCloseTo(6 * 2 + 10 * 0.5)
  const h = hollow(door.outline, false, door.from, 5, -1)
  const without = area({ index: h.index, position: h.position })
  expect(without).toBeCloseTo(10 * 5 + 6)
  reveal(h, rest, restSawn.sides, door.outline, door.from)
  expect(area({ index: h.index, position: h.position }) - without).toBeCloseTo(10)
})

it('a lid comes off at its seam, and what is left has a rim round its hollow', () => {
  const lid = {
    outline: [
      [-4, -3],
      [4, -3],
      [4, 3],
      [-4, 3],
    ] as Array<[number, number]>,
    level: true,
    from: 1,
    to: 5,
  }
  const mouth: Array<[number, number]> = [
    [-2, -1],
    [2, -1],
    [2, 1],
    [-2, 1],
  ]
  const { piece, rest, restSawn } = cutPieces(box(6, 6, 4), lid)
  const p = piece.attributes.position!.array
  for (let i = 1; i < p.length; i += 3) expect(p[i]).toBeGreaterThanOrEqual(1 - 1e-6)
  const before = area(of(rest))
  closeRim(rest, restSawn.end, mouth, true)
  // (6 × 4 but for the mouth of 4 × 2; its corners are drawn slanting)
  expect(area(of(rest)) - before).toBeGreaterThan(12)
  expect(area(of(rest)) - before).toBeLessThanOrEqual(16 + 1e-6)
})
