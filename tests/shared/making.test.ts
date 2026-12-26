/** Making several at once: how many the pockets are enough for. */
import { expect, it } from 'vitest'
import { plan, type HasTag, type Ingredient } from '../../src/sdk'
import { readyFirst, timesOver } from '../../src/shared/making'

const none = () => false
const times = (ings: Ingredient[], pocket: Map<string, number>, hasTag: HasTag, most: number) => timesOver((n) => !!plan(ings, pocket, hasTag, n), most)

it('counts how many times over there is enough of everything, up to a limit', () => {
  const chair = [
    { item: 'wood', count: 3 },
    { item: 'cloth', count: 1 },
  ]
  expect(
    times(
      chair,
      new Map([
        ['wood', 10],
        ['cloth', 2],
      ]),
      none,
      20,
    ),
  ).toBe(2)
  expect(times(chair, new Map([['wood', 10]]), none, 20)).toBe(0)
  expect(
    times(
      chair,
      new Map([
        ['wood', 999],
        ['cloth', 999],
      ]),
      none,
      20,
    ),
  ).toBe(20)
})

it('does not count a thing twice when a kind of things is wanted beside it', () => {
  const pie = [
    { tag: '#fruit', count: 1 },
    { item: 'apple', count: 1 },
  ]
  const fruit = (id: string, tag: string) => tag === '#fruit' && ['apple', 'pear'].includes(id)
  expect(times(pie, new Map([['apple', 4]]), fruit, 20)).toBe(2)
  expect(
    times(
      pie,
      new Map([
        ['apple', 4],
        ['pear', 4],
      ]),
      fruit,
      20,
    ),
  ).toBe(4)
})

it('puts what can be made first and keeps the order otherwise', () => {
  expect(readyFirst([1, 2, 3, 4], (n) => n % 2 === 0)).toEqual([2, 4, 1, 3])
})
