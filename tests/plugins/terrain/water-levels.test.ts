import { describe, expect, it } from 'vitest'
import { sampleWaterFlow, waterCharacter } from '../../../src/engine/render/waterCharacter'
import { visualWaterLevels } from '../../../src/plugins/terrain/waterCells'

describe('the level of the water as it is drawn', () => {
  it('continues under a plank bridge but does not tunnel through a stone cap', () => {
    const w = {
      sizeX: 8,
      sizeZ: 3,
      height: 10,
      AIR: 'air',
      surfaceY(x: number, z: number) {
        return z === 1 && (x === 3 || x === 6) ? 7 : 5
      },
      getBlock(x: number, y: number, z: number): string {
        if (y < 0 || y >= 10) return 'air'
        if (y < 5) return 'earth'
        if (z !== 1) return 'air'
        if (x === 3 && y === 6) return 'core:planks'
        if (x === 6 && y === 6) return 'stone'
        return y === 5 ? 'water' : 'air'
      },
    }
    const steps = visualWaterLevels(w, (id) => id === 'water')
    let step = steps.next()
    while (!step.done) step = steps.next()
    const { height, ground } = step.value
    const at = (x: number) => height[x + 8]!
    expect(at(2)).toBe(6)
    expect(at(3)).toBe(6)
    expect(at(6)).toBe(0)
    expect(ground[3 + 8]).toBe(7)
    const m = waterCharacter(8, 3, (x, z) => (height[x + z * 8] ? 'river' : null), {
      levelAt: (x, z) => height[x + z * 8]!,
      groundAt: (x, z) => ground[x + z * 8]!,
    })
    // Open west end drains, the stone cap breaks the connection to the east.
    expect(sampleWaterFlow(m, 3.5, 1.5).strength).toBeGreaterThan(0.5)
    expect(sampleWaterFlow(m, 3.5, 1.5).x).toBeLessThan(-0.8)
  })
})
