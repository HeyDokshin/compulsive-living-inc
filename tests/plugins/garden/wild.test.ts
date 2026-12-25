/** What the rain bred of wild flowers on an older island is told from what the player planted. */
import { expect, it } from 'vitest'
import { bredWild, type Grown } from '../../../src/plugins/garden/wild'

const flower = (x: number, z: number, more: Partial<Grown> = {}): Grown => ({ x, z, species: 'garden:tulip', wild: false, watered: -1, ...more })

it('a chain of its like leads back to a wild one; a watered flower, another kind and a bed apart stay the player’s', () => {
  const child = flower(5, 4)
  const grandchild = flower(6, 5)
  const all = [
    flower(4, 4, { wild: true }),
    child,
    grandchild,
    flower(3, 3, { watered: 12 }),
    flower(4, 5, { species: 'garden:rose' }),
    flower(20, 20),
    flower(21, 20),
  ]
  expect(bredWild(all)).toEqual([child, grandchild])
  // where none is known to be wild, all are the player's
  expect(bredWild([flower(1, 1), flower(2, 1)])).toEqual([])
})
