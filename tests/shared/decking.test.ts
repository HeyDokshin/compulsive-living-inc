/** The carpentry of paths, trails and piers: every spot under one board, across the way, on beams, changed only near a cell taken up. */
import { describe, expect, it } from 'vitest'
import { boardsWay, DECK_REACH, layDecking, type Board, type DeckAt, type DeckCell, type DeckSizes } from '../../src/shared/decking'

const S: DeckSizes = { top: 0.12, thick: 0.06, gap: 0.03, out: 0, uneven: 0.02, beam: 0.09, drop: 0.1, inset: 0.1 }
const N = 40

/** `#` boards, `o` boards of another look, `^` the same a step higher; the first row is z 0. */
function deck(rows: string[], ox = 10, oz = 10): Map<string, DeckCell> {
  const cells = new Map<string, DeckCell>()
  rows.forEach((row, z) =>
    [...row].forEach((c, x) => {
      if (c !== '.') cells.set(`${ox + x},${oz + z}`, { y: c === '^' ? 9 : 8, look: c === 'o' ? 'dark' : 'light' })
    }),
  )
  return cells
}
const of =
  (cells: Map<string, DeckCell>): DeckAt =>
  (x, z) =>
    cells.get(`${x},${z}`)
const lay = (cells: Map<string, DeckCell>, boards = 3) => layDecking(of(cells), 0, 0, N, N, S, () => boards)
const box = (b: Board) => (b.way === 'x' ? { x0: b.a0, x1: b.a1, z0: b.w0, z1: b.w1 } : { x0: b.w0, x1: b.w1, z0: b.a0, z1: b.a1 })

const SHAPES: Record<string, string[]> = {
  trail: ['##########', '##########'],
  bend: ['#######', '#######', '##.....', '##.....', '##.....'],
  winding: ['##......', '####....', '..####..', '....####', '......##'],
  narrow: ['#####', '....#', '....#'],
  square: ['#####', '#####', '#####', '#####', '#####'],
  one: ['#'],
  'two woods and a step': ['##oo##^^', '##oo##^^'],
  holed: ['#######', '###.###', '#######'],
}

describe.each(Object.entries(SHAPES))('boards of a %s', (_name, rows) => {
  const cells = deck(rows)
  const { boards } = lay(cells)

  it('cover each cell once, and nothing beside them', () => {
    for (const [key] of cells) {
      const [x, z] = key.split(',').map(Number) as [number, number]
      for (let i = 0; i < 12; i++) {
        // (the middles of boards three to a cell, whichever way they lie)
        const [px, pz] = [x + 1 / 6 + (i % 3) / 3, z + 1 / 6 + Math.floor(i / 4) / 3]
        const over = boards.filter((b) => {
          const r = box(b)
          return px > r.x0 && px < r.x1 && pz > r.z0 && pz < r.z1
        })
        expect(over, `${px},${pz}`).toHaveLength(1)
        expect(over[0]!.look).toBe(cells.get(key)!.look)
        expect(over[0]!.y).toBeCloseTo(cells.get(key)!.y + S.top)
      }
    }
    for (const b of boards) {
      const r = box(b)
      for (const [x, z] of [
        [r.x0 + 0.05, r.z0 + 0.05],
        [r.x1 - 0.05, r.z1 - 0.05],
      ] as const)
        expect(cells.has(`${Math.floor(x)},${Math.floor(z)}`)).toBe(true)
    }
  })

  it('are one to three cells long, nailed down at both ends', () => {
    for (const b of boards) {
      const long = Math.round(b.a1 - b.a0)
      expect(long).toBeGreaterThanOrEqual(1)
      expect(long).toBeLessThanOrEqual(3)
      expect(b.nails).toHaveLength(long + 1)
      expect(b.nails[0]! - b.a0).toBeLessThan(0.15)
      expect(b.a1 - b.nails.at(-1)!).toBeLessThan(0.15)
    }
  })

  it('lie on beams at every nail', () => {
    const { beams } = lay(cells)
    for (const b of boards)
      for (const a of b.nails) {
        const w = (b.w0 + b.w1) / 2
        const under = beams.some((m) => m.way !== b.way && Math.abs(m.w - a) < 0.07 && m.a0 <= w && m.a1 >= w && Math.abs(m.y + S.thick - b.y) < 1e-6)
        expect(under, `${b.way} ${a} ${w}`).toBe(true)
      }
  })
})

it('boards lie across the way a path goes, round a bend too', () => {
  const at = of(deck(SHAPES.bend!))
  expect(boardsWay(at, 15, 10)).toBe('z')
  expect(boardsWay(at, 10, 14)).toBe('x')
})

it('an edge board runs along the ends of the boards where nothing lies beyond them', () => {
  const { beams } = lay(deck(SHAPES.trail!))
  expect(beams.filter((b) => b.edge).map((b) => [b.way, b.a0, b.a1, +b.w.toFixed(3)])).toEqual([
    ['x', 10, 20, 10.045],
    ['x', 10, 20, 11.955],
  ])
})

it('sides are open only where nothing of that height lies beside them', () => {
  const cells = deck(['####', '####'])
  cells.set('14,10', { y: 8, look: 'dark' })
  const { boards } = lay(cells)
  const light = boards.filter((b) => b.look === 'light')
  for (const b of light) expect(b.open.slice(0, 2)).toEqual([true, true])
  expect(light.filter((b) => b.open[2])).toHaveLength(1)
  expect(light.filter((b) => b.open[3])).toHaveLength(0) // (the dark cell lies beside a part of the last one)
})

it('no two neighbours of a wide floor end at the same joint', () => {
  const { boards } = lay(deck(Array.from({ length: 9 }, () => '#########')))
  const rows = new Map<number, Set<number>>()
  for (const b of boards) {
    const row = Math.round(b.w0 * 3)
    rows.set(row, (rows.get(row) ?? new Set()).add(Math.round(b.a0)))
  }
  // (all begin at the edge of the floor)
  const clashes = [...rows].flatMap(([row, starts]) => [...(rows.get(row + 1) ?? [])].filter((a) => a !== 10 && starts.has(a)))
  expect(clashes).toEqual([])
})

it('a cell taken up moves the boards near it and no others; the pieces of an island make the whole', () => {
  const rows = Array.from({ length: 3 }, () => '#'.repeat(29))
  const cells = deck(rows, 2, 4)
  const before = lay(cells).boards
  cells.delete('5,5')
  const after = new Set(lay(cells).boards.map((b) => JSON.stringify(b)))
  const moved = before.filter((b) => !after.has(JSON.stringify(b)))
  expect(moved.length).toBeGreaterThan(0)
  for (const b of moved) expect(Math.abs(box(b).x0 - 5)).toBeLessThanOrEqual(DECK_REACH)
  const parts = [0, 16, 32].flatMap((x) => layDecking(of(cells), x, 0, x + 16, N, S, () => 3).boards)
  expect(new Set(parts.map((b) => JSON.stringify(b)))).toEqual(after)
})
