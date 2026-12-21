import { describe, expect, it } from 'vitest'
import { cssRadius, GLASS_STRIDE, GlassMotion, packGlass, type GlassView } from '../../../src/engine/render/glassShapes'

describe('liquid glass shapes', () => {
  // a 400×300 CSS px canvas at (10, 20) drawn at 2× into an 800×600 buffer
  const view: GlassView = { left: 10, top: 20, scaleX: 2, scaleY: 2, width: 800, height: 600 }
  const at = (out: Float32Array, i: number) => [...out.slice(i * GLASS_STRIDE, i * GLASS_STRIDE + 6)]

  it('moves a screen box into buffer pixels, origin bottom-left', () => {
    const out = new Float32Array(GLASS_STRIDE * 2)
    // 100×40 at the canvas's top-left corner
    expect(packGlass(out, 1, 10, 20, 100, 40, 12, 0.5, 0, view)).toBe(true)
    expect(at(out, 1)).toEqual([100, 560, 100, 40, 24, 0.5])
    expect(at(out, 0)).toEqual([0, 0, 0, 0, 0, 0])
  })

  it('keeps corners within the box: a pill, a circle', () => {
    const out = new Float32Array(GLASS_STRIDE)
    packGlass(out, 0, 50, 50, 200, 60, 999, 1, 0, view)
    expect(out[4]).toBe(60)
    packGlass(out, 0, 50, 50, 80, 80, 40, 3, 0, view)
    expect(out[4]).toBe(80)
    expect(out[5]).toBe(1)
  })

  it('skips what shows nothing', () => {
    const out = new Float32Array(GLASS_STRIDE)
    expect(packGlass(out, 0, 50, 50, 0, 40, 0, 1, 0, view)).toBe(false)
    expect(packGlass(out, 0, 50, 50, 40, 40, 0, 0, 0, view)).toBe(false)
    expect(packGlass(out, 0, 50, 50, 40, 40, 0, NaN, 0, view)).toBe(false)
    expect(packGlass(out, 0, 500, 50, 40, 40, 0, 1, 0, view)).toBe(false)
    expect(packGlass(out, 0, -60, 50, 40, 40, 0, 1, 0, view)).toBe(false)
    expect(at(out, 0)).toEqual([0, 0, 0, 0, 0, 0])
    // just off the canvas, until turned: then a corner reaches onto it
    expect(packGlass(out, 0, -34, 50, 40, 40, 0, 1, 0, view)).toBe(false)
    expect(packGlass(out, 0, -34, 50, 40, 40, 0, 1, Math.PI / 4, view)).toBe(true)
    expect(out[6]).toBeCloseTo(-Math.PI / 4)
  })

  it('reads computed corner radii', () => {
    expect(cssRadius('24px', 100)).toBe(24)
    expect(cssRadius('50%', 120)).toBe(60)
    expect(cssRadius('0px', 120)).toBe(0)
    expect(cssRadius('', 120)).toBe(0)
  })
})

describe('liquid glass motion', () => {
  it('measures once after a change, then rests', () => {
    const m = new GlassMotion()
    expect(m.due(0, 3000)).toBe(true)
    expect(m.due(16, 3000)).toBe(false)
    m.touch()
    expect(m.due(32, 3000)).toBe(true)
    expect(m.due(48, 3000)).toBe(false)
  })

  it('measures every frame while something moves, and the frame after it stops', () => {
    const m = new GlassMotion()
    m.due(0, 3000)
    m.start(10)
    m.start(12)
    expect(m.due(16, 3000)).toBe(true)
    expect(m.due(32, 3000)).toBe(true)
    m.end(40)
    expect(m.due(48, 3000)).toBe(true)
    m.end(50)
    expect(m.due(64, 3000)).toBe(true)
    expect(m.due(80, 3000)).toBe(false)
    // more ends than starts do not go below zero
    m.end(90)
    m.due(96, 3000)
    m.start(100)
    m.end(110)
    m.due(112, 3000)
    expect(m.due(128, 3000)).toBe(false)
  })

  it('forgets a motion whose end never came', () => {
    const m = new GlassMotion()
    m.start(0)
    expect(m.due(2000, 3000)).toBe(true)
    expect(m.due(3500, 3000)).toBe(false)
  })
})
