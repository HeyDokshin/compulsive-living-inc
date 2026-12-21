import { describe, expect, it } from 'vitest'
import { flowAt, stillAt, waterCharacter } from '../../../src/engine/render/waterCharacter'
import type { WaterKind } from '../../../src/engine/world/places'

/** A little island, 12 × 7: a river runs along z = 3 from x = 2 to the sea at x ≥ 10; a pond at (3…4, 5…6)… */
const kind = (x: number, z: number): WaterKind | null => {
  if (x >= 10) return 'sea'
  if (z === 3 && x >= 2) return 'river'
  if (x === 5 && z === 1) return 'pond'
  return null
}
const map = waterCharacter(12, 7, kind)

describe('what kind of water it is', () => {
  it('a pond stands still', () => {
    expect(stillAt(map, 5, 1)).toBe(1)
    expect(flowAt(map, 5, 1).strength).toBe(0)
  })

  it('a river runs down to the sea', () => {
    for (const x of [3, 6, 9]) {
      const f = flowAt(map, x, 3)
      expect(f.strength).toBe(1)
      expect(f.x).toBeGreaterThan(0.9)
      expect(Math.abs(f.z)).toBeLessThan(0.1)
      expect(stillAt(map, x, 3)).toBe(0)
    }
  })

  it('the sea and the land are neither', () => {
    for (const [x, z] of [
      [11, 3],
      [0, 0],
    ] as const) {
      expect(stillAt(map, x, z)).toBe(0)
      expect(flowAt(map, x, z).strength).toBe(0)
    }
  })

  it('a river that reaches no sea stands still', () => {
    const lake = waterCharacter(8, 3, (x, z) => (z === 1 && x > 1 && x < 6 ? 'river' : null))
    expect(flowAt(lake, 3, 1).strength).toBe(0)
    expect(stillAt(lake, 3, 1)).toBe(1)
  })

  it('a bend turns the water with it', () => {
    // down along x = 2, then along z = 5 out to the sea
    const bend = waterCharacter(12, 8, (x, z) => (x >= 10 ? 'sea' : (x === 2 && z >= 1 && z <= 5) || (z === 5 && x >= 2) ? 'river' : null))
    expect(flowAt(bend, 2, 2).z).toBeGreaterThan(0.9)
    expect(flowAt(bend, 7, 5).x).toBeGreaterThan(0.9)
  })
})
