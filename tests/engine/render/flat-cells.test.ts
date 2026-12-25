/** Cells whose ground plugins draw themselves: a set each, how high one stands in them, the level pieces under boards. */
import { describe, expect, it } from 'vitest'
import { FlatCells } from '../../../src/engine/render/FlatCells'

const W = 32
const at = (x: number, z: number) => x + z * W
const level = () => true
const cells = () => new FlatCells(() => W)

describe('flat cells', () => {
  it('each plugin has a set of its own: one going leaves the others', () => {
    const f = cells()
    const changed: number[] = []
    f.set('piers:deck', new Set([at(3, 3)]), 0, changed)
    f.set('decking:boards', new Set([at(5, 5), at(6, 5)]), 0.12, changed)
    expect(changed.splice(0)).toEqual([at(3, 3), at(5, 5), at(6, 5)])
    f.set('piers:deck', null, 0, changed)
    expect(changed.splice(0)).toEqual([at(3, 3)])
    expect(f.has(3.5, 3.5)).toBe(false)
    expect(f.has(5.5, 5.5)).toBe(true)
    // the same again is no change; one cell less is one
    f.set('decking:boards', new Set([at(5, 5), at(6, 5)]), 0.12, changed)
    expect(changed).toEqual([])
    f.set('decking:boards', new Set([at(5, 5)]), 0.12, changed)
    expect(changed).toEqual([at(6, 5)])
  })

  it('one stands on the boards, on the block’s top on a deck, and steps up onto boards beside them', () => {
    const f = cells()
    f.set('piers:deck', new Set([at(3, 3)]), 0, [])
    f.set('decking:boards', new Set([at(10, 10)]), 0.12, [])
    expect(f.rise(3.5, 3.5, level)).toBe(0)
    expect(f.rise(10.01, 10.99, level)).toBe(0.12)
    let last = 0.12
    for (let x = 11; x < 11.3; x += 0.02) {
      const up = f.rise(x, 10.5, level)
      expect(up).toBeLessThanOrEqual(last)
      expect(last - up).toBeLessThan(0.03)
      last = up
    }
    expect(last).toBe(0)
    // from the foot of a terrace there is no way up onto them
    expect(f.rise(11.02, 10.5, () => false)).toBe(0)
    // and a blade of grass beside them stands on the ground
    expect(f.rise(11.02, 10.5, null)).toBe(0)
    expect(f.rise(10.5, 10.5, null)).toBe(0.12)
  })

  it('the ground under boards comes in few pieces, one height each, every cell once', () => {
    const f = cells()
    const boards = new Set<number>()
    for (let x = 4; x < 12; x++) for (const z of [6, 7]) boards.add(at(x, z))
    for (let z = 8; z < 12; z++) boards.add(at(4, z))
    f.set('decking:boards', boards, 0.12, [])
    f.set('piers:deck', new Set([at(20, 20)]), 0, [])
    const seen: number[] = []
    let pieces = 0
    f.boards(
      (x) => (x < 8 ? 5 : 7),
      (x0, z0, x1, z1, top) => {
        pieces++
        for (let z = z0; z < z1; z++)
          for (let x = x0; x < x1; x++) {
            seen.push(at(x, z))
            expect(top).toBe(x < 8 ? 5 : 7)
          }
      },
    )
    expect(pieces).toBe(3)
    expect(seen.sort((a, b) => a - b)).toEqual([...boards].sort((a, b) => a - b))
  })
})
