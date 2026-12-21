/** The pure moves of the introduction: turning the view by quarters, the arrow at the edge of the screen. */
import { describe, expect, it } from 'vitest'
import { quarterTurn } from '../../../src/plugins/onboarding/arrival'
import { edgeArrow, onScreen } from '../../../src/plugins/onboarding/edge'

describe('turning the view by quarters', () => {
  it('goes the short way round', () => {
    expect(quarterTurn(0, 0)).toBe(0)
    expect(quarterTurn(0, 1)).toBe(1)
    expect(quarterTurn(0, 2)).toBe(2)
    expect(quarterTurn(0, 3)).toBe(-1)
    expect(quarterTurn(3, 0)).toBe(1)
    expect(quarterTurn(1, 0)).toBe(-1)
    expect(quarterTurn(2, 0)).toBe(2)
  })

  it('ends at the view asked for, from any view', () => {
    for (let now = 0; now < 4; now++) for (let want = 0; want < 4; want++) expect((((now + quarterTurn(now, want)) % 4) + 4) % 4).toBe(want)
  })
})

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
