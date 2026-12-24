import { describe, expect, it } from 'vitest'
import { LampGrid, CELL_LAMPS, lampFade } from '../../../src/engine/render/lampGrid'
import { LampList } from '../../../src/engine/render/lamps'

/** A street of lamps along x, 6 blocks apart, each reaching 5 blocks. */
const street = (n: number) => {
  const lamps = new LampList()
  for (let i = 0; i < n; i++) lamps.add(100 + i * 6, 12, 50, 1, 0.8, 0.5, 1, 5)
  return lamps
}
/** Light on a spot of ground from the lamps the grid lists for its cell (what the shader adds up). */
const lit = (grid: LampGrid, x: number, y: number, z: number) => {
  let sum = 0
  for (let s = 0; s < CELL_LAMPS; s++) {
    const id = grid.at(x, z, s)
    if (id < 0) break
    sum += lampFade(grid.data[id * 4]! - x, grid.data[id * 4 + 1]! - y, grid.data[id * 4 + 2]! - z, grid.data[id * 4 + 3]!)
  }
  return sum
}
/** The same from every lamp there is. */
const all = (lamps: LampList, x: number, y: number, z: number) => {
  let sum = 0
  for (let i = 0; i < lamps.count; i++) sum += lampFade(lamps.data[i * 8]! - x, lamps.data[i * 8 + 1]! - y, lamps.data[i * 8 + 2]! - z, lamps.data[i * 8 + 7]!)
  return sum
}

describe('lamps listed by where they reach', () => {
  it('a spot is lit by the lamps of its cell exactly as by all the lamps', () => {
    const lamps = street(12)
    const grid = new LampGrid(48, 96)
    grid.build(lamps, 130, 12, 50, 32, 1)
    expect(grid.count).toBe(12)
    expect(grid.dropped).toBe(0)
    for (let x = 90; x < 175; x += 0.7) for (const z of [44.2, 48.1, 50, 53.3, 56.9]) expect(lit(grid, x, 11, z)).toBeCloseTo(all(lamps, x, 11, z), 6)
  })

  it('a lamp is not listed where it does not reach', () => {
    const lamps = new LampList()
    lamps.add(100, 12, 50, 1, 1, 1, 1, 5)
    const grid = new LampGrid(48, 96)
    grid.build(lamps, 100, 12, 50, 32, 1)
    expect(grid.at(100, 50, 0)).toBe(0)
    expect(grid.at(104, 53, 0)).toBe(0)
    expect(grid.at(108, 50, 0)).toBe(-1)
    expect(grid.at(100, 58, 0)).toBe(-1)
  })

  it('walking does not switch lamps: the light on a spot is the same wherever the camera is', () => {
    const lamps = street(12)
    const grid = new LampGrid(48, 96)
    const seen: number[] = []
    for (let cam = 100; cam <= 166; cam += 1.3) {
      grid.build(lamps, cam, 12, 50, 32, 1)
      seen.push(lit(grid, 131, 11, 51))
    }
    for (const v of seen) expect(v).toBeCloseTo(seen[0]!, 6)
    expect(seen[0]).toBeGreaterThan(0)
  })

  it('with only four lamps at once (the old way) the same walk does switch them', () => {
    const lamps = street(12)
    const grid = new LampGrid(48, 96)
    const seen = new Set<string>()
    for (let cam = 100; cam <= 166; cam += 1.3) {
      grid.build(lamps, cam, 12, 50, 4, 1)
      seen.add(lit(grid, 131, 11, 51).toFixed(4))
    }
    expect(seen.size).toBeGreaterThan(1)
  })

  it('keeps the lamps that matter most where the camera looks when there are more than allowed', () => {
    const lamps = street(40)
    const grid = new LampGrid(48, 96)
    grid.build(lamps, 100 + 20 * 6, 12, 50, 16, 1)
    expect(grid.count).toBe(16)
    const xs = Array.from({ length: 16 }, (_, i) => grid.data[i * 4]!)
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(100 + 12 * 6)
    expect(Math.max(...xs)).toBeLessThanOrEqual(100 + 28 * 6)
  })

  it('a crowded cell keeps its strongest lamps and counts what it left out', () => {
    const lamps = new LampList()
    for (let i = 0; i < 7; i++) lamps.add(100 + i * 0.3, 12, 50, 1, 1, 1, 1 + i, 6)
    const grid = new LampGrid(48, 96)
    grid.build(lamps, 100, 12, 50, 32, 1)
    expect(grid.dropped).toBeGreaterThan(0)
    const ids = [0, 1, 2, 3].map((s) => grid.at(101, 50, s))
    // the brightest four of the seven (indices into the chosen list, best first: the brightest come first)
    expect(ids.filter((id) => id < 0)).toEqual([])
    expect(ids.filter((id) => grid.color[id * 4]! < 4)).toEqual([])
  })

  it('brightness scales the colour, and the cells do not swim with the camera', () => {
    const lamps = street(3)
    const grid = new LampGrid(48, 96)
    grid.build(lamps, 100.2, 12, 50.9, 32, 0.5)
    expect(grid.color[0]).toBeCloseTo(0.5, 6)
    const [x, z] = [grid.originX, grid.originZ]
    grid.build(lamps, 100.9, 12, 51.4, 32, 0.5)
    expect(grid.originX).toBe(x)
    expect(grid.originZ).toBe(z)
    expect(Number.isInteger(grid.originX / grid.cell)).toBe(true)
  })

  it('makes nothing new from frame to frame', () => {
    const lamps = street(12)
    const grid = new LampGrid(48, 96)
    grid.build(lamps, 130, 12, 50, 32, 1)
    const [cells, data, color] = [grid.cells, grid.data, grid.color]
    grid.build(lamps, 140, 12, 50, 32, 1)
    expect(grid.cells).toBe(cells)
    expect(grid.data).toBe(data)
    expect(grid.color).toBe(color)
  })
})
