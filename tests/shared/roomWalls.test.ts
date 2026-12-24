import { describe, expect, it } from 'vitest'
import { wallColumn } from '../../src/shared/roomWalls'

function world(height = 16) {
  const blocks = new Map<number, string>()
  return {
    height,
    AIR: 'air',
    getBlock: (_x: number, y: number) => blocks.get(y) ?? 'air',
    setBlock: (_x: number, y: number, _z: number, id: string) => void blocks.set(y, id),
  }
}

describe('a wall cell of a room', () => {
  it('is solid as high as the wall and open above it', () => {
    const w = world()
    wallColumn(w, 3, 5, 9, 3, 'shop:wall')
    expect([9, 10, 11, 12, 13].map((y) => w.getBlock(3, y))).toEqual(['shop:wall', 'shop:wall', 'shop:wall', 'air', 'air'])
  })

  it('loses what a taller wall of an older save left above it', () => {
    const w = world()
    wallColumn(w, 3, 5, 9, 4, 'shop:wall')
    wallColumn(w, 3, 5, 9, 3, 'shop:wall')
    expect(w.getBlock(3, 12)).toBe('air')
    expect(w.getBlock(3, 11)).toBe('shop:wall')
  })

  it('is open all the way up at a door, and never writes above the world', () => {
    const w = world(11)
    wallColumn(w, 3, 5, 9, 4, 'shop:wall')
    expect(w.getBlock(3, 11)).toBe('air')
    wallColumn(w, 3, 5, 9, 4, null)
    expect([9, 10].map((y) => w.getBlock(3, y))).toEqual(['air', 'air'])
  })
})
