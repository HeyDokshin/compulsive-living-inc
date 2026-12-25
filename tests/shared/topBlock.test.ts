import { expect, it } from 'vitest'
import { topBlockY } from '../../src/shared/topBlock'

const column = (...blocks: string[]) => ({ height: 8, AIR: 'air', ground: 3, getBlock: (_x: number, y: number) => blocks[y] ?? 'air' })

it('finds the top block itself, water too', () => {
  expect(topBlockY(column('core:sand', 'core:grass'), 0, 0)).toBe(1)
  expect(topBlockY(column('core:sand', 'core:water', 'core:water'), 0, 0)).toBe(2)
  expect(topBlockY(column('core:sand', 'air', 'core:cliff'), 0, 0)).toBe(2)
})

it('an empty column: the level of the ground', () => {
  expect(topBlockY(column(), 0, 0)).toBe(3)
})
