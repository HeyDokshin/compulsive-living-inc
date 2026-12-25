import { describe, expect, it } from 'vitest'
import { gripAt, leans, slide, type Slide } from '../../../src/plugins/push/slide'

describe('pushing', () => {
  const box = { x0: 5, z0: 5, x1: 6, z1: 7 }
  const grip = (x: number, z: number) => gripAt(x, z, box, 0.95, 0.36, 0.3)

  it('is taken hold of from the side one stands at, never round a corner or from afar', () => {
    expect(grip(4.5, 5.5)).toMatchObject({ dx: 1, dz: 0, x: 4.64, z: 5.5 })
    expect(grip(6.5, 6.9)).toMatchObject({ dx: -1, dz: 0, z: 6.7 })
    expect(grip(5.1, 7.6)).toMatchObject({ dx: 0, dz: -1, x: 5.3 })
    expect(grip(4.5, 4.5)).toBeNull()
    expect(grip(3.9, 5.5)).toBeNull()
    expect(grip(5.5, 5.5)).toBeNull()
  })

  it('is pushed by walking against it and pulled by walking away, not sideways', () => {
    expect(leans(0, 0, 1, 0, 0.5)).toBe(0)
    expect(leans(0.7, 0.7, 1, 0, 0.5)).toBe(1)
    expect(leans(0, 1, 1, 0, 0.5)).toBe(0)
    expect(leans(-1, 0, 1, 0, 0.5)).toBe(-1)
  })

  it('comes to rest in a cell: the one ahead, or the one it left', () => {
    const on: Slide = { at: 0, back: false, past: 0 }
    expect(slide(on, 0.5, true, 2)).toBe(false)
    expect(slide(on, 0.1, false, 2)).toBe(false)
    expect(on.at).toBeCloseTo(0.7)
    expect(slide(on, 0.2, false, 2)).toBe(true)
    expect(on.at).toBe(1)
    const off: Slide = { at: 0.2, back: true, past: 0 }
    expect(slide(off, 0.05, false, 2)).toBe(false)
    expect(slide(off, 0.05, false, 2)).toBe(true)
    expect(off.at).toBe(0)
  })

  it('keeps what is left of a tick for the next step, so that it goes on evenly', () => {
    const on: Slide = { at: 0.9, back: false, past: 0 }
    expect(slide(on, 0.15, true, 2)).toBe(true)
    expect(on.at).toBe(1)
    expect(on.past).toBeCloseTo(0.05)
  })
})
