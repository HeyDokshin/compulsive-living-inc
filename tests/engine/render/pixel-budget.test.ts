import { describe, expect, it } from 'vitest'
import { canvasAntialias, canvasRatio, pixelRatio, upscaleSharpen } from '../../../src/engine/render/pixelBudget'

const render = { maxPixelRatio: 2, maxPixels: 4.5, fewer: false, fewerPixels: 1.5, supersample: 1 }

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

  it('has fewer pixels for a GPU that does not keep up, never more than the budget was', () => {
    const slow = { ...render, fewer: true }
    expect(pixelRatio(2, 1920, 1080, slow)).toBeCloseTo(Math.sqrt(1.5e6 / (1920 * 1080)), 6)
    expect(pixelRatio(2, 1920, 1080, { ...slow, maxPixels: 1.3 })).toBeCloseTo(Math.sqrt(1.3e6 / (1920 * 1080)), 6)
    // a small window has fewer than that anyway
    expect(pixelRatio(1, 1280, 720, slow)).toBe(1)
  })

  it('gives the plain ratio for a container with no size yet', () => {
    expect(pixelRatio(2, 0, 0, { ...render, supersample: 1.5 })).toBe(3)
  })
})

describe('how many pixels the canvas has under a stretched picture', () => {
  const screen = { ratio: 2, pixels: 6 }
  it("is the screen's, within its own caps", () => {
    expect(canvasRatio(2, 1440, 900, 1.1, screen)).toBe(2)
    expect(canvasRatio(3, 390, 844, 1.5, screen)).toBe(2)
    expect(canvasRatio(2, 2560, 1440, 0.9, screen)).toBeCloseTo(Math.sqrt(6e6 / (2560 * 1440)), 6)
  })

  it("is the picture's own when there is nothing to stretch, or next to nothing", () => {
    expect(canvasRatio(1, 1280, 720, 1, screen)).toBe(1)
    expect(canvasRatio(2, 1280, 720, 1.95, screen)).toBe(1.95)
    // drawn with more than the screen has: the browser scales it down
    expect(canvasRatio(1, 1280, 720, 1.5, screen)).toBe(1.5)
  })
})

describe('what the canvas itself needs', () => {
  it('is antialiased only when the scene is drawn straight onto it', () => {
    // with post effects the scene goes into targets of its own: the canvas gets a finished picture
    expect(canvasAntialias({ postfx: true })).toBe(false)
    expect(canvasAntialias({ postfx: false })).toBe(true)
  })
})

describe('how much a stretched picture is sharpened', () => {
  it('leaves alone a picture drawn pixel for pixel, or with more pixels than the screen has', () => {
    expect(upscaleSharpen(2, 2, 0.6)).toBe(0)
    expect(upscaleSharpen(1, 1.5, 0.6)).toBe(0)
    expect(upscaleSharpen(2, 0, 0.6)).toBe(0)
  })

  it('sharpens more the further the browser stretches it, up to the amount asked for', () => {
    // a 2× screen drawn at 1.6×: stretched 1.25 times, half way to the full amount
    expect(upscaleSharpen(2, 1.6, 0.6)).toBeCloseTo(0.3, 6)
    expect(upscaleSharpen(2, 1.31, 0.6)).toBeCloseTo(0.6, 6)
    expect(upscaleSharpen(2, 1, 0.6)).toBe(0.6)
    expect(upscaleSharpen(2, 1, 0)).toBe(0)
  })
})
