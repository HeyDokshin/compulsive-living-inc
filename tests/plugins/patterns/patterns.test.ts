import { describe, expect, it } from 'vitest'
import { encodePattern, PATTERN_GRID } from '../../../src/sdk'
import { blank, drop, keep, loadSaved, paint } from '../../../src/plugins/patterns/logic'

const drawn = (on: number[]) => on.reduce<readonly boolean[]>((c, i) => paint(c, i, true), blank())

describe('drawing a pattern', () => {
  it('starts blank, a square of cells', () => {
    expect(blank()).toHaveLength(PATTERN_GRID * PATTERN_GRID)
    expect(blank().some(Boolean)).toBe(false)
  })
  it('paints a cell or rubs it out, never in place', () => {
    const a = blank()
    const b = paint(a, 5, true)
    expect(b[5]).toBe(true)
    expect(a[5]).toBe(false)
    expect(paint(b, 5, false)[5]).toBe(false)
    expect(paint(b, 5, true)).toBe(b)
    expect(paint(b, 999, true)).toBe(b)
  })
})

describe('the patterns kept', () => {
  const name = 'Клеточка'
  it('keeps a drawing under a name', () => {
    const got = keep([], drawn([1, 2]), name, 12)
    expect(got.result).toBe('saved')
    expect(got.list).toEqual([{ id: encodePattern(drawn([1, 2])), name }])
  })
  it('an empty drawing or an empty name is not kept; names are trimmed and cut', () => {
    expect(keep([], blank(), name, 12).result).toBe('empty')
    expect(keep([], drawn([1]), '   ', 12).result).toBe('unnamed')
    expect(keep([], drawn([1]), `  ${'я'.repeat(60)} `, 12).list[0]!.name).toHaveLength(24)
  })
  it('the same drawing again only takes the new name', () => {
    const once = keep([], drawn([1]), 'А', 12).list
    const twice = keep(once, drawn([1]), 'Б', 12)
    expect(twice.result).toBe('renamed')
    expect(twice.list).toEqual([{ id: once[0]!.id, name: 'Б' }])
  })
  it('there is room for so many and no more', () => {
    const two = keep(keep([], drawn([1]), 'А', 2).list, drawn([2]), 'Б', 2).list
    const third = keep(two, drawn([3]), 'В', 2)
    expect(third.result).toBe('full')
    expect(third.list).toBe(two)
  })
  it('a pattern is thrown away by its id', () => {
    const two = keep(keep([], drawn([1]), 'А', 5).list, drawn([2]), 'Б', 5).list
    expect(drop(two, two[0]!.id)).toEqual([two[1]])
  })
  it('loads what was kept, leaving out what is broken, the doubles and the overflow', () => {
    const a = encodePattern(drawn([1]))
    const b = encodePattern(drawn([2]))
    expect(loadSaved(undefined, 12)).toEqual([])
    expect(
      loadSaved({ saved: [{ id: a, name: 'А' }, { id: 'own:bad', name: 'x' }, { id: a, name: 'ещё' }, null, { id: b, name: 7 }, { id: b, name: 'Б' }] }, 12),
    ).toEqual([
      { id: a, name: 'А' },
      { id: b, name: 'Б' },
    ])
    expect(
      loadSaved(
        {
          saved: [
            { id: a, name: 'А' },
            { id: b, name: 'Б' },
          ],
        },
        1,
      ),
    ).toHaveLength(1)
  })
})
