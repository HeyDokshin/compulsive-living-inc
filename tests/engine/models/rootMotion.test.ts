import { describe, expect, it } from 'vitest'
import { cadence, fitRootMotion, pinRootMotion, strideOf } from '../../../src/engine/models/rootMotion'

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

  it('step as far as the planted feet slide back', () => {
    // each foot: half the loop on the ground sliding back 0.6, half in the air coming forward
    const n = 40
    const foot = (shift: number) => {
      const y: number[] = []
      const z: number[] = []
      for (let i = 0; i < n; i++) {
        const t = (i / n + shift) % 1
        y.push(t < 0.5 ? 0 : Math.sin((t - 0.5) * 2 * Math.PI) * 0.2)
        z.push(t < 0.5 ? 0.3 - t * 1.2 : -0.3 + (t - 0.5) * 1.2)
      }
      return { y, z }
    }
    expect(strideOf([foot(0), foot(0.5)], 1)).toBeCloseTo(1.2, 2)
    expect(strideOf([foot(0), foot(0.5)], 2)).toBeCloseTo(1.2, 2)
    expect(strideOf([], 1)).toBe(0)
  })

  it('keep step with the ground, however slow', () => {
    expect(cadence(1.2, 1.2, 3)).toBe(1)
    expect(cadence(0.06, 1.2, 3)).toBeCloseTo(0.05)
    expect(cadence(100, 1.2, 3)).toBe(3)
    expect(cadence(1, 0, 3)).toBe(0)
  })
})
