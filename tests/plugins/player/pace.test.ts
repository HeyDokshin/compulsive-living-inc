import { describe, expect, it } from 'vitest'
import { Pace } from '../../../src/plugins/player/pace'

describe('the pace button', () => {
  const cfg = { tapGap: 0.5, hold: 0.25 }
  it('tapped again and again runs, then stops by itself', () => {
    const p = new Pace(cfg)
    p.press(0)
    expect(p.gait(0.1, false)).toBe(null)
    p.press(0.3)
    expect(p.gait(0.35, true)).toBe('run')
    p.press(0.6)
    expect(p.gait(1, false)).toBe('run')
    expect(p.gait(1.2, false)).toBe(null)
  })
  it('held walks slowly, even after running', () => {
    const p = new Pace(cfg)
    p.press(0)
    p.press(0.2)
    expect(p.gait(0.5, true)).toBe('sneak')
    expect(p.gait(0.6, false)).toBe(null)
  })
})
