import { describe, expect, it } from 'vitest'
import { Taps } from '../../../src/plugins/player/taps'

describe('taps on the island', () => {
  const make = () => new Taps({ gap: 0.35, reach: 40 })
  it('the second quick one in the same place is a double', () => {
    const t = make()
    expect(t.press(0, 100, 100)).toBe(false)
    expect(t.press(0.3, 110, 95)).toBe(true)
    expect(t.press(0.5, 110, 95)).toBe(true) // and on
  })
  it('too late or too far is a new one', () => {
    const t = make()
    t.press(0, 100, 100)
    expect(t.press(0.5, 100, 100)).toBe(false)
    expect(t.press(0.6, 200, 100)).toBe(false)
  })
  it('a press that became a gesture does not count', () => {
    const t = make()
    t.press(0, 100, 100)
    t.forget()
    expect(t.press(0.1, 100, 100)).toBe(false)
  })
})
