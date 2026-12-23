import { describe, expect, it } from 'vitest'
import { canvasAntialias, pixelRatio } from '../../../src/engine/render/pixelBudget'

const render = { maxPixelRatio: 2, maxPixels: 4.5, supersample: 1 }

describe('how many pixels the picture is drawn with', () => {
  it("is the device's ratio, capped by the quality's", () => {
    expect(pixelRatio(1, 1280, 720, render)).toBe(1)
    expect(pixelRatio(3, 800, 600, render)).toBe(2)
    expect(pixelRatio(2, 800, 600, { ...render, maxPixelRatio: 1.5 })).toBe(1.5)
  })

  it('is capped by the budget of pixels on a big dense screen', () => {
    // 2560 × 1440 at 2× would be 14.7 million pixels; 4.5 million allow 1.105×
    expect(pixelRatio(2, 2560, 1440, render)).toBeCloseTo(Math.sqrt(4.5e6 / (2560 * 1440)), 6)
  })

  it('draws more pixels than the screen has when supersampling, on top of the caps', () => {
    expect(pixelRatio(1, 1280, 720, { ...render, supersample: 1.25 })).toBe(1.25)
    expect(pixelRatio(1, 1280, 720, { ...render, supersample: 1.5 })).toBe(1.5)
    // the budget is the screen's: supersampling is asked for knowingly and multiplies what the budget allowed
    const capped = Math.sqrt(4.5e6 / (2560 * 1440))
    expect(pixelRatio(2, 2560, 1440, { ...render, supersample: 1.5 })).toBeCloseTo(capped * 1.5, 6)
  })

  it('gives the plain ratio for a container with no size yet', () => {
    expect(pixelRatio(2, 0, 0, { ...render, supersample: 1.5 })).toBe(3)
  })
})

describe('what the canvas itself needs', () => {
  it('is antialiased only when the scene is drawn straight onto it', () => {
    // with post effects the scene goes into targets of its own: the canvas gets a finished picture
    expect(canvasAntialias({ postfx: true })).toBe(false)
    expect(canvasAntialias({ postfx: false })).toBe(true)
  })
})
