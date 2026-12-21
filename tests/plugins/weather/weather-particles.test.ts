/** Wisps of mist stay round the camera: one that drifts out of reach comes back in on the other side. */
import { describe, expect, it } from 'vitest'
import { REACH, wrap } from '../../../src/plugins/weather/particles'

describe('mist round the camera', () => {
  it('leaves a wisp within reach where it is', () => {
    expect(wrap(103, 100)).toBe(103)
    expect(wrap(100 - REACH + 1, 100)).toBe(100 - REACH + 1)
  })

  it('brings one that is out of reach back in on the other side, as far in as it was out', () => {
    expect(wrap(100 + REACH + 2, 100)).toBe(100 - REACH + 2)
    expect(wrap(100 - REACH - 5, 100)).toBe(100 + REACH - 5)
    expect(wrap(-40.5, -3)).toBeCloseTo(-40.5 + REACH * 2)
  })

  it('keeps every wisp within reach, however far the camera went', () => {
    for (let v = -500; v < 500; v += 7.3) {
      const w = wrap(v, 12.5)
      expect(Math.abs(w - 12.5)).toBeLessThanOrEqual(REACH)
      const turns = (w - v) / (REACH * 2)
      expect(turns).toBeCloseTo(Math.round(turns), 9)
    }
  })
})
