import { describe, expect, it } from 'vitest'
import { headTo, type HeadPose } from '../../../src/plugins/faces/heads'

const cfg = { headTurn: 15, headLift: 14 }
const settle = (head: HeadPose, at: Parameters<typeof headTo>[1], mood = 0) => {
  for (let i = 0; i < 180; i++) headTo(head, at, mood, cfg, 1 / 60)
  return head
}
const fresh = (): HeadPose => ({ turn: 0, up: 0, held: false })

describe('a head in a conversation', () => {
  it('turns to the other one, no further than a neck goes', () => {
    expect(settle(fresh(), { x: 0.1, y: 0, z: 1 }).turn).toBeCloseTo(5.7, 0)
    expect(settle(fresh(), { x: 1, y: 0, z: 0.2 }).turn).toBeCloseTo(15, 1)
    expect(settle(fresh(), { x: -1, y: 0, z: 0.2 }).turn).toBeCloseTo(-15, 1)
  })

  it('goes up to a taller one and down to a shorter one', () => {
    expect(settle(fresh(), { x: 0, y: 0.3, z: 1.3 }).up).toBeGreaterThan(4)
    expect(settle(fresh(), { x: 0, y: -0.3, z: 1.3 }).up).toBeLessThan(-4)
  })

  it('hangs with a sad mood, and is given back once straight again', () => {
    const head = settle(fresh(), { x: 1, y: 0, z: 1 }, -6)
    expect(head.up).toBeCloseTo(-6, 1)
    expect(head.held).toBe(true)
    // (straight, not nearly: whoever plays it writes it no more)
    expect(settle(head, null)).toEqual({ turn: 0, up: 0, held: false })
  })
})
