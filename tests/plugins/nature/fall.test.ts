import { describe, expect, it } from 'vitest'
import { fallPose, fallTime, type FallPose } from '../../../src/plugins/nature/fall'

const rules = { seconds: 0.5, bounce: 0.09, squash: 0.2 }
const from: FallPose = { x: 0.8, y: 1.6, z: -0.4, roll: 2, size: 0.7, tall: 1 }
const at = (age: number, r = rules, f = from) => {
  const out: FallPose = { x: 9, y: 9, z: 9, roll: 9, size: 9, tall: 9 }
  return { moving: fallPose(age, f, r, out), ...out }
}

describe('falling out of a tree', () => {
  it('hangs on the branch until its turn', () => {
    expect(at(-0.3)).toEqual({ moving: true, ...from })
    expect(at(0)).toEqual({ moving: true, ...from })
  })

  it('ends exactly where it lies, and stays there', () => {
    for (const age of [fallTime(rules) + 1e-6, 5]) expect(at(age)).toEqual({ moving: false, x: 0, y: 0, z: 0, roll: 0, size: 1, tall: 1 })
  })

  it('gathers speed, never goes under the ground and hops once, low', () => {
    const ys: number[] = []
    for (let age = 0; age <= fallTime(rules); age += 0.005) ys.push(at(age).y)
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(0)
    expect(at(0.1).y - at(0.2).y).toBeLessThan(at(0.3).y - at(0.4).y)
    const after = ys.slice(Math.ceil(0.5 / 0.005))
    expect(Math.max(...after)).toBeLessThanOrEqual(from.y * rules.bounce + 1e-9)
    expect(Math.max(...after)).toBeGreaterThan(0)
  })

  it('does not jump from one frame to the next', () => {
    let last = at(0)
    for (let age = 0; age < 1.2; age += 1 / 60) {
      const now = at(age)
      expect(Math.abs(now.y - last.y)).toBeLessThan(0.12)
      expect(Math.hypot(now.x - last.x, now.z - last.z)).toBeLessThan(0.04)
      expect(Math.abs(now.roll - last.roll)).toBeLessThan(0.1)
      expect(Math.abs(now.size - last.size)).toBeLessThan(0.02)
      last = now
    }
  })

  it('grows from a fruit on a branch to one to pick up, is pressed flat as it lands and springs back', () => {
    expect(at(0).size).toBe(0.7)
    expect(at(0.5).size).toBe(1)
    expect(at(0.501).tall).toBeLessThan(0.85)
    expect(at(0.6).tall).toBeGreaterThan(1)
  })

  it('without a hop it lies still on landing; onto higher ground it does not dip', () => {
    expect(at(0.5, { seconds: 0.5, bounce: 0, squash: 0 }).moving).toBe(false)
    expect(at(0.2, rules, { ...from, y: -0.2 }).y).toBe(0)
  })
})
