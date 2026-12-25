import { describe, expect, it } from 'vitest'
import { coast, stroll, turnBy } from '@shared/stroll'

const rules = { speed: 1.7, gather: 6, turn: 6.5, corner: 0.32, arrive: 0.7 }
const DT = 1 / 20

function walk(cells: Array<[number, number]>, rotY = 0) {
  const at = { x: 0.5, z: 0.5, rotY }
  const path = cells.map(([x, z]) => ({ x, z }))
  const rows: Array<{ x: number; z: number; v: number; rotY: number }> = []
  let v = 0
  for (let i = 0; i < 400 && path.length; i++) {
    const { x, z } = at
    v = stroll(at, path, v, rules, DT)
    rows.push({ x: at.x, z: at.z, v: Math.hypot(at.x - x, at.z - z) / DT, rotY: at.rotY })
  }
  return { at, rows, left: path.length }
}

describe('walking a path of cells', () => {
  it('gets going and stops little by little, and keeps its pace over the cells between', () => {
    const { at, rows, left } = walk(Array.from({ length: 6 }, (_, i) => [0, i + 1]))
    expect(left).toBe(0)
    expect(at).toMatchObject({ x: 0.5, z: 6.5 })
    for (let i = 1; i < rows.length - 1; i++) expect(Math.abs(rows[i]!.v - rows[i - 1]!.v)).toBeLessThanOrEqual(rules.gather * DT + 0.02)
    // it used to lose a quarter of its speed at every cell
    for (const r of rows.filter((r) => r.z > 1.2 && r.z < 5.6)) expect(r.v).toBeCloseTo(rules.speed, 2)
    expect(rows.at(-2)!.v).toBeLessThan(rules.speed * 0.5)
  })

  it('takes a corner in an arc, close to the cell and never sideways', () => {
    const { at, rows, left } = walk([
      [0, 1],
      [0, 2],
      [1, 2],
      [2, 2],
    ])
    expect(left).toBe(0)
    expect(at).toMatchObject({ x: 2.5, z: 2.5 })
    for (const r of rows) {
      // on the way from (0.5, 0.5) to (0.5, 2.5) to (2.5, 2.5)
      const off = Math.min(r.z <= 2.5 ? Math.abs(r.x - 0.5) : 9, r.x >= 0.5 ? Math.abs(r.z - 2.5) : 9)
      expect(off).toBeLessThan(0.3)
    }
  })

  it('turns on the spot first when the way is behind it', () => {
    const { rows, left } = walk(
      [
        [0, -1],
        [0, -2],
      ],
      0,
    )
    expect(left).toBe(0)
    expect(rows[2]!.v).toBe(0)
    expect(rows[2]!.rotY).not.toBe(0)
    expect(Math.max(...rows.map((r) => r.z))).toBeLessThanOrEqual(0.5)
  })

  it('comes to a stop within a step when it is called off', () => {
    const at = { x: 0, z: 0, rotY: 0 }
    let v = rules.speed
    for (let i = 0; i < 40 && v > 0; i++) v = coast(at, v, rules, DT)
    expect(v).toBe(0)
    expect(at.z).toBeLessThan(0.3)
  })

  it('turns the short way', () => {
    expect(turnBy(3, -3, 0.1)).toBeCloseTo(3.1)
    expect(turnBy(3, -3, 1)).toBe(-3)
  })
})
