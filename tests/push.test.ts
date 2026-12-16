import { describe, expect, it } from 'vitest'
import { leans, pushDir, slide, type Slide } from '../src/plugins/push/slide'

describe('pushing', () => {
  it('goes straight on from where one stands, never round a corner', () => {
    expect(pushDir(4, 4, 5, 4)).toEqual({ dx: 1, dz: 0 })
    expect(pushDir(4, 4, 4, 3)).toEqual({ dx: 0, dz: -1 })
    expect(pushDir(4, 4, 5, 5)).toBeNull()
    expect(pushDir(4, 4, 4, 4)).toBeNull()
    expect(pushDir(4, 4, 6, 4)).toBeNull()
  })

  it('is the button held, or walking against it as well: not away from it or past it', () => {
    expect(leans(0, 0, 1, 0, 0.5)).toBe(true)
    expect(leans(0.7, 0.7, 1, 0, 0.5)).toBe(true)
    expect(leans(0, 1, 1, 0, 0.5)).toBe(false)
    expect(leans(-1, 0, 1, 0, 0.5)).toBe(false)
  })

  it('comes to rest in a cell: the one ahead, or the one it left', () => {
    const on: Slide = { at: 0, back: false }
    expect(slide(on, 0.5, true, 2)).toBe(false)
    expect(slide(on, 0.1, false, 2)).toBe(false)
    expect(on.at).toBeCloseTo(0.7)
    expect(slide(on, 0.2, false, 2)).toBe(true)
    expect(on.at).toBe(1)
    const off: Slide = { at: 0.2, back: true }
    expect(slide(off, 0.05, false, 2)).toBe(false)
    expect(slide(off, 0.05, false, 2)).toBe(true)
    expect(off.at).toBe(0)
  })
})
