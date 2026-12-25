import { describe, expect, it } from 'vitest'
import { cadence, contactsOf, evenSteps, fitRootMotion, loopAt, pinRootMotion, riseOf, strideOf, strideUnder } from '../../../src/engine/models/rootMotion'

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

  /** Feet of a plain walk: `down` of the loop on the ground at `floor`, going back 0.6 in that time. */
  const walk = (down: number, floor = 0) =>
    [0, 0.5].map((shift) => {
      const y: number[] = []
      const z: number[] = []
      for (let i = 0; i < 48; i++) {
        const t = (i / 48 + shift) % 1
        const air = (t - down) / (1 - down)
        y.push(floor + (t < down ? 0 : Math.sin(air * Math.PI) * 0.2))
        z.push(t < down ? 0.3 - (0.6 * t) / down : -0.3 + 0.6 * air)
      }
      return { y, z }
    })
  const share = (a: ArrayLike<number>) => Array.from(a).reduce((x, y) => x + y, 0) / a.length

  it('bear the weight while the foot goes back low, and not while it comes forward', () => {
    for (const down of [0.4, 0.6]) {
      const [l, r] = walk(down).map((f) => contactsOf(f, 0.6 / down))
      expect(share(l!)).toBeCloseTo(down, 1)
      expect(loopAt(l!, down / 2)).toBe(1)
      expect(loopAt(l!, down + (1 - down) / 2)).toBe(0)
      // the other foot half a loop later
      expect(loopAt(r!, down / 2)).toBeCloseTo(loopAt(l!, down / 2 + 0.5), 5)
    }
    // someone who does not go anywhere stands on both
    expect(share(contactsOf(walk(0.5)[0]!, 0))).toBe(1)
  })

  it('carry the body as far as the planted feet go back', () => {
    const feet = walk(0.5)
    const contacts = feet.map((f) => contactsOf(f, 1.2))
    expect(strideUnder(feet, contacts)).toBeCloseTo(1.2, 1)
    expect(strideUnder(feet, [new Float32Array(48), new Float32Array(48)])).toBe(0)
  })

  it('tell how much too low or high a clip has its soles', () => {
    const feet = walk(0.5, -0.04)
    expect(
      riseOf(
        feet,
        feet.map((f) => contactsOf(f, 1.2)),
        0.01,
      ),
    ).toBeCloseTo(0.05, 2)
  })

  it('give a foot without a step of its own the other one half a loop later', () => {
    const own = contactsOf(walk(0.5)[0]!, 1.2)
    const [l, r] = evenSteps(own, new Float32Array(48))
    expect(l).toBe(own)
    expect(loopAt(r, 0.75)).toBe(loopAt(own, 0.25))
  })
})
