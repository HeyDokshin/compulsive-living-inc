/** Favourites of the shop: first in the catalogue, waited for when they are not there. */
import { expect, it } from 'vitest'
import { awaited, likedFirst, toggled } from '../../../src/plugins/shop/liked'

const shelves = [
  { id: 'daily', name: 'Поделки', goods: [{ id: 'a' }, { id: 'b' }] },
  { id: 'seeds', name: 'Саженцы', goods: [{ id: 'c' }] },
]

it('comes first under a heading of its own, once each, and a shelf left empty is not shown', () => {
  expect(likedFirst(shelves, ['c', 'b', 'gone'], 'Избранное')).toEqual([
    { id: 'liked', name: 'Избранное', goods: [{ id: 'b' }, { id: 'c' }] },
    { id: 'daily', name: 'Поделки', goods: [{ id: 'a' }] },
  ])
  expect(likedFirst(shelves, ['gone'], 'Избранное')).toEqual(shelves)
})

it('is waited for while it is not brought', () => {
  expect(awaited(['c', 'gone'], [{ id: 'a' }, { id: 'c' }])).toEqual(['gone'])
})

it('a heart is given and taken back', () => {
  expect(toggled(['a'], 'b')).toEqual(['a', 'b'])
  expect(toggled(['a', 'b'], 'a')).toEqual(['b'])
})
