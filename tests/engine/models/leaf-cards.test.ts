import { describe, expect, it } from 'vitest'
import { SphereGeometry } from 'three'
import { CARD_POINTS, growCards } from '../../../src/engine/models/leafCards'

/** A ball of crown on nothing, its lower part bark. */
function ball(leafyAbove = -Infinity) {
  const g = new SphereGeometry(8, 32, 24)
  const position = g.getAttribute('position').array
  const n = position.length / 3
  const crown = new Uint8Array(n * 4)
  for (let i = 0; i < n; i++) crown.set([position[i * 3 + 1]! > leafyAbove ? 255 : 0, 200, 128, 255], i * 4)
  return { position, normal: g.getAttribute('normal').array, uv: g.getAttribute('uv').array, crown, index: g.index!.array }
}
const RULES = { count: 900, size: 1.5, width: 0.6, stand: 0.4, droop: 0.6 }

describe('single leaves on a crown', () => {
  it('stand on the crown, their light that of the crown under them', () => {
    const c = growCards(ball(), RULES)
    let worst = 1
    for (let p = 0; p < c.root.length; p += 3) {
      const r = Math.hypot(c.root[p]!, c.root[p + 1]!, c.root[p + 2]!)
      expect(r).toBeGreaterThan(7.8)
      expect(r).toBeLessThan(8.01)
      worst = Math.min(worst, (c.root[p]! * c.normal[p]! + c.root[p + 1]! * c.normal[p + 1]! + c.root[p + 2]! * c.normal[p + 2]!) / r)
    }
    expect(worst).toBeGreaterThan(0.8)
  })
  it('grow on leaves only, never on bark', () => {
    const c = growCards(ball(0), RULES)
    for (let p = 1; p < c.root.length; p += 3) expect(c.root[p]).toBeGreaterThan(-0.01)
    expect(growCards(ball(100), RULES).index).toHaveLength(0)
  })
  it('any first part of them is spread over the whole crown', () => {
    const c = growCards(ball(), RULES)
    const some = 120
    const eighths = Array.from({ length: 8 }, () => 0) as number[]
    for (let k = 0; k < some; k++) {
      const p = k * CARD_POINTS * 3
      eighths[(c.root[p]! > 0 ? 1 : 0) + (c.root[p + 1]! > 0 ? 2 : 0) + (c.root[p + 2]! > 0 ? 4 : 0)]!++
    }
    for (const n of eighths) expect(n).toBeGreaterThan(some / 8 / 2)
  })
  it('hang down the sides, and are the same every time', () => {
    const c = growCards(ball(), RULES)
    let down = 0
    for (let k = 0; k < RULES.count; k++) {
      const p = k * CARD_POINTS * 3
      if (c.position[p + 5 * 3 + 1]! < c.position[p + 1]!) down++
    }
    expect(down / RULES.count).toBeGreaterThan(0.65)
    expect(growCards(ball(), RULES)).toEqual(c)
  })
})
