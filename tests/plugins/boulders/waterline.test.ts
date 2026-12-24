import { describe, expect, it } from 'vitest'
import { obstacleDistance } from '../../../src/engine/render/waterCharacter'
import { waterlineObstacle } from '../../../src/plugins/boulders/waterline'

describe('a rock where the water meets it', () => {
  it('uses the transformed triangle section of a tapering rock, rather than its largest radius', () => {
    const p = new Float32Array([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1, 0, 2, 0])
    const indices = [0, 1, 4, 1, 2, 4, 2, 3, 4, 3, 0, 4, 0, 2, 1, 0, 3, 2]
    const lower = waterlineObstacle(p, indices, 0, 0.5)!,
      upper = waterlineObstacle(p, indices, 0, 1.5)!
    expect(lower.radius).toBeGreaterThan(upper.radius * 2.9)
    expect(obstacleDistance(lower, 0, 0)).toBeCloseTo(-0.75)
    expect(obstacleDistance(upper, 0.5, 0)).toBeCloseTo(0.25)
    expect(waterlineObstacle(p, indices, 0, 3)).toBeNull()
  })
})
