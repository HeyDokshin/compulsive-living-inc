import { describe, expect, it } from 'vitest'
import { swing } from '../../src/shared/swing'

/** The farthest it got, and the seconds until it stood. */
function run(rings: number, dt = 1 / 60) {
  const s = { x: 0, v: 0 }
  let most = 0
  let t = 0
  while (swing(s, 1, 2, rings, dt) && t < 30) {
    most = Math.max(most, s.x)
    t += dt
  }
  return { most, t, x: s.x }
}

describe('a small spring', () => {
  it('comes to where it is to be and stands still there', () => {
    for (const rings of [0, 0.5, 0.9]) {
      const { x, t } = run(rings)
      expect(x).toBe(1)
      expect(t).toBeLessThan(6)
    }
    expect(swing({ x: 1, v: 0 }, 1, 2, 0.5, 0.016)).toBe(false)
  })
  it('swings past only when it rings', () => {
    expect(run(0).most).toBeLessThanOrEqual(1.001)
    expect(run(0.7).most).toBeGreaterThan(1.1)
  })
  it('holds through a long frame', () => {
    expect(run(0.7, 0.2).most).toBeLessThan(2)
    expect(run(0.7, 3).x).toBe(1)
  })
})
