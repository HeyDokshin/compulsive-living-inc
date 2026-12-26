/** The pure moves of the introduction: the arrow at the edge of the screen. */
import { describe, expect, it } from 'vitest'
import { Config } from '../../../src/plugins/onboarding/config'
import { edgeArrow, onScreen, overDoor } from '../../../src/plugins/onboarding/edge'

describe('the arrow at the edge of the screen', () => {
  it('shows only for a marker off screen (or close to its edge)', () => {
    expect(onScreen(0, 0)).toBe(true)
    expect(onScreen(0.9, -0.8)).toBe(true)
    expect(onScreen(0.95, 0)).toBe(false)
    expect(onScreen(0, -0.9)).toBe(false)
  })

  it('sits just inside the edge, on the line from the middle to the marker, pointing at it', () => {
    const a = { left: 0, top: 0, angle: 0 }
    // far to the right: at the right edge, mid height, pointing right
    edgeArrow(3, 0, a)
    expect([a.left, a.top]).toEqual([95, 50])
    expect(a.angle).toBeCloseTo(0)
    // straight up (ndc y up, the screen's y down): at the top, pointing up
    edgeArrow(0, 2, a)
    expect(a.left).toBe(50)
    expect(a.top).toBeCloseTo(8)
    expect(a.angle).toBeCloseTo(-Math.PI / 2)
    // down and to the left: the bottom edge is met first, and the arrow keeps the direction
    edgeArrow(-1.8, -1.8, a)
    expect(a.left).toBeCloseTo(8)
    expect(a.top).toBeCloseTo(92)
    expect(a.angle).toBeCloseTo((Math.PI * 3) / 4)
  })
})

describe('the marker at the shop', () => {
  const shop = { transform: { x: 55.5, y: 8, z: 64.5 }, blocker: { w: 7, d: 5, h: 7 } }
  const { markerDoor, markerBob } = Config.parse({})

  it('hangs before the front wall, over the door and under the eaves: a marker over the roof is never in the picture', () => {
    const p = overDoor(shop, markerDoor, { x: 0, y: 0, z: 0 })
    expect(p.z).toBeGreaterThan(shop.transform.z + shop.blocker.d / 2)
    expect(Math.abs(p.x - shop.transform.x)).toBeLessThan(shop.blocker.w / 2)
    // its tip (0.3 under its middle) clears the 1.68 door opening at the lowest of its bobbing
    expect(p.y - shop.transform.y - markerBob - 0.3).toBeGreaterThan(1.68)
    expect(p.y - shop.transform.y).toBeLessThan(shop.blocker.h / 2)
  })
})
