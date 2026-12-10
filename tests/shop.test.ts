import { describe, expect, it } from 'vitest'
import { followSpot, giveWay, nextLevel, shelfCount } from '../src/plugins/shop/levels'

describe('shop levels', () => {
  it('shows a shelf by level, or not yet', () => {
    const daily = { count: 3, levels: [3, 6, 12, 16, 16] }
    expect([1, 2, 3, 4, 5].map((l) => shelfCount(daily, l))).toEqual([3, 6, 12, 16, 16])
    const catalog = { count: 0, levels: [-1, -1, -1, -1, 0] }
    expect(shelfCount(catalog, 4)).toBeNull()
    expect(shelfCount(catalog, 5)).toBe(0)
    expect(shelfCount({ count: 7 }, 3)).toBe(7)
    expect(shelfCount(daily, 9)).toBe(16)
  })

  it('knows the next level', () => {
    const levels = [
      { level: 2, bells: 10 },
      { level: 3, bells: 20 },
    ]
    expect(nextLevel(levels, 1)?.bells).toBe(10)
    expect(nextLevel(levels, 3)).toBeNull()
  })
})

describe('Тоша walking along', () => {
  it('stands behind and to the side, never in front', () => {
    const s = { x: 0, z: 0 }
    expect(followSpot({ x: 5.5, z: 5.5, rotY: 0 }, () => true, 1.4, s)).toBe(true)
    expect(s.z).toBeLessThan(5.5) // facing +z: she is behind
    expect(Math.hypot(s.x - 5.5, s.z - 5.5)).toBeCloseTo(1.4, 1)
  })

  it('takes another free spot, or none', () => {
    // facing −z, and only the cells in front are free: nowhere to stand
    const onlyInFront = (_x: number, z: number) => z < 5
    const s2 = { x: 0, z: 0 }
    expect(followSpot({ x: 5.5, z: 5.5, rotY: Math.PI }, onlyInFront, 1.4, s2)).toBe(false)
    expect(followSpot({ x: 5.5, z: 5.5, rotY: 0 }, (x) => x < 5, 1.4, s2)).toBe(true)
    expect(Math.floor(s2.x)).toBeLessThan(5)
  })
})

describe('nobody walks through anybody', () => {
  it('steps aside, slides along a shelf, and says when it cannot', () => {
    const a = { x: 1, z: 1 }
    expect(giveWay(a, { x: 1.5, z: 1 }, 0.8, () => true)).toBe(true)
    expect(a.x).toBeCloseTo(0.7)
    const stuck = { x: 1, z: 1 }
    expect(giveWay(stuck, { x: 1.5, z: 1 }, 0.8, () => false)).toBe(false)
    expect(stuck).toEqual({ x: 1, z: 1 })
    const still = { x: 5, z: 5 }
    expect(giveWay(still, { x: 1, z: 1 }, 0.8, () => false)).toBe(true)
  })
})
