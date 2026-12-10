import { describe, expect, it } from 'vitest'
import { clipRate, fitRootMotion, pinRootMotion } from '../src/engine/models/rootMotion'

describe('skinned clips', () => {
  it('pin the root to its first spot on the floor, keeping its height', () => {
    const v = new Float32Array([0.1, 1, 0.2, 0.5, 1.1, 0.9, 1.2, 0.95, 2.4])
    pinRootMotion(v)
    expect([...v].map((n) => +n.toFixed(2))).toEqual([0.1, 1, 0.2, 0.1, 1.1, 0.2, 0.1, 0.95, 0.2])
  })

  it('fit a character with shorter legs', () => {
    const v = fitRootMotion(new Float32Array([0.1, 0.6, 0.2, 0.1, 0.3, 0.2]), 0.6, [0, 0.4, -0.1])
    expect([...v].map((n) => +n.toFixed(2))).toEqual([0, 0.4, -0.1, 0, 0.2, -0.1])
  })

  it('play faster for a faster gait, within reason', () => {
    expect(clipRate(1, 1)).toBe(1)
    expect(clipRate(1.5, 1)).toBe(1.5)
    expect(clipRate(0.01, 1)).toBe(0.45)
    expect(clipRate(9, 1)).toBe(2.2)
  })
})
