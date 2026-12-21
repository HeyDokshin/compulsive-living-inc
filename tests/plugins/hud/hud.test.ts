import { describe, expect, it } from 'vitest'
import { Calm } from '../../../src/plugins/hud/calm'

describe('minimal HUD calm', () => {
  it('hushes after walking a while and wakes after standing a moment', () => {
    const c = new Calm(0.4, 0.7)
    expect(c.step(true, 0.2)).toBe(false)
    expect(c.step(true, 0.25)).toBe(true)
    // a short stop doesn't bring it back
    expect(c.step(false, 0.3)).toBe(true)
    expect(c.step(true, 0.1)).toBe(true)
    expect(c.step(false, 0.5)).toBe(true)
    expect(c.step(false, 0.25)).toBe(false)
  })

  it('a few steps do not hide it', () => {
    const c = new Calm(0.4, 0.7)
    for (let i = 0; i < 10; i++) {
      expect(c.step(true, 0.15)).toBe(false)
      expect(c.step(false, 0.15)).toBe(false)
    }
  })

  it('a window or a swing of a tool starts the wait again', () => {
    const c = new Calm(0.1, 3)
    c.step(true, 1)
    c.step(false, 2.5)
    c.stir()
    expect(c.step(false, 2.5)).toBe(true)
    expect(c.step(false, 0.6)).toBe(false)
  })

  it('wakes at once when asked', () => {
    const c = new Calm(0.1, 5)
    c.step(true, 1)
    expect(c.hushed).toBe(true)
    c.wake()
    expect(c.hushed).toBe(false)
    expect(c.step(true, 0.05)).toBe(false)
  })
})
