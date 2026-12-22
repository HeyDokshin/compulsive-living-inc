import { describe, expect, it } from 'vitest'
import { moveCell, type Cell } from '../../../src/engine/items/cells'

const max = () => 10

describe('a stack dragged onto a cell', () => {
  it('moves into an empty one', () => {
    const cells: Cell[] = [{ id: 'a', count: 3 }, null]
    expect(moveCell(cells, 0, cells, 1, max)).toBe(true)
    expect(cells).toEqual([null, { id: 'a', count: 3 }])
  })

  it('changes places with another thing', () => {
    const cells: Cell[] = [
      { id: 'a', count: 3 },
      { id: 'b', count: 1 },
    ]
    expect(moveCell(cells, 0, cells, 1, max)).toBe(true)
    expect(cells).toEqual([
      { id: 'b', count: 1 },
      { id: 'a', count: 3 },
    ])
  })

  it('tops up a stack of the same thing and leaves what does not fit', () => {
    const cells: Cell[] = [
      { id: 'a', count: 4 },
      { id: 'a', count: 8 },
      { id: 'a', count: 10 },
    ]
    expect(moveCell(cells, 0, cells, 1, max)).toBe(true)
    expect(cells.map((c) => c?.count)).toEqual([2, 10, 10])
    // a full stack takes nothing
    expect(moveCell(cells, 0, cells, 2, max)).toBe(false)
    expect(cells.map((c) => c?.count)).toEqual([2, 10, 10])
  })

  it('does not merge things finished differently: they swap', () => {
    const red = { material: 'paint', color: '#f00' } as never
    const cells: Cell[] = [
      { id: 'a', count: 1, finish: red },
      { id: 'a', count: 1 },
    ]
    expect(moveCell(cells, 0, cells, 1, max)).toBe(true)
    expect(cells[0]).toEqual({ id: 'a', count: 1 })
    expect(cells[1]!.finish).toBe(red)
  })

  it('goes between two rows of cells, both ways', () => {
    const chest: Cell[] = [null, { id: 'b', count: 2 }]
    const pockets: Cell[] = [{ id: 'a', count: 5 }]
    expect(moveCell(pockets, 0, chest, 0, max)).toBe(true)
    expect(moveCell(chest, 1, pockets, 0, max)).toBe(true)
    expect(chest).toEqual([{ id: 'a', count: 5 }, null])
    expect(pockets).toEqual([{ id: 'b', count: 2 }])
  })

  it('changes nothing when there is nothing to drag, nowhere to put it, or it is put back', () => {
    const cells: Cell[] = [{ id: 'a', count: 3 }, null]
    expect(moveCell(cells, 1, cells, 0, max)).toBe(false)
    expect(moveCell(cells, 0, cells, 0, max)).toBe(false)
    expect(moveCell(cells, 0, cells, 2, max)).toBe(false)
    expect(moveCell(cells, 0, cells, -1, max)).toBe(false)
    expect(cells).toEqual([{ id: 'a', count: 3 }, null])
  })
})
