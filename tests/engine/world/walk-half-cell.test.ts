import { describe, expect, it } from 'vitest'
import { Walking, type Box, type WalkGround } from '../../../src/engine/world/land/walk'

describe('walking by furniture on the half cell', () => {
  const part: Box = { x0: 5.5, z0: 5, x1: 6, z1: 6 }
  const ground: WalkGround = { top: () => 1, thing: (x, z) => (x === 5 && z === 5 ? 0 : -1), part: () => part }
  it('goes through the free half of its cell, not through it', () => {
    const w = new Walking(ground, { radius: 0.3, step: 1, drop: 1 })
    const by = { x: 5.1, y: 1, z: 3 }
    w.move(by, 0, 4)
    expect(by.z).toBeCloseTo(7)
    const at = { x: 3, y: 1, z: 5.5 }
    w.move(at, 4, 0)
    expect(at.x).toBeCloseTo(5.2, 1)
  })
})
