import { expect, it } from 'vitest'
import { seat } from '../../../src/plugins/museum/places'

const sea = { def: { holds: 'fish', places: ['sea'], stand: 's' }, cells: 2 } as const
const river = { def: { holds: 'fish', places: ['river', 'pond'], stand: 's' }, cells: 3 } as const
const moss = { def: { holds: 'bug', stand: 's' }, cells: 4 } as const
const shelves = [sea, river, moss].map((s) => ({ ...s, def: { ...s.def, places: 'places' in s.def ? [...s.def.places] : undefined } }))
const fish = (id: string, ...place: string[]) => ({ id, kind: 'fish', place })
const ids = (cells: Array<Array<{ id: string }>>) => cells.map((c) => c.map((s) => s.id))

it('seats everybody by where they live, in the order they are listed, any number of them', () => {
  const all = [fish('a', 'river'), fish('b', 'sea'), fish('c', 'pond'), fish('d', 'sea'), fish('e', 'sea'), { id: 'x', kind: 'bug' }]
  const [inSea, inRiver, onMoss] = seat('fish', all, shelves)
  expect(ids(inSea!)).toEqual([['b', 'e'], ['d']]) // the third goes round to the first cell
  expect(ids(inRiver!)).toEqual([['a'], ['c'], []])
  expect(ids(onMoss!)).toEqual([[], [], [], []])
})

it('keeps everyone where they were when others are added after them, and finds a place for one from nowhere', () => {
  const all = [fish('a', 'river'), fish('b', 'sea')]
  const before = seat('fish', all, shelves).map(ids)
  const after = seat('fish', [...all, fish('m', 'a mod’s lake'), fish('n')], shelves).map(ids)
  expect(after[0]![0]).toEqual(before[0]![0])
  expect(after[1]![0]).toEqual(before[1]![0])
  expect(after.flat(2).sort()).toEqual(['a', 'b', 'm', 'n'])
})
