import { describe, expect, it } from 'vitest'
import { closestBox, pickPad, Repeater, stepTab, typed, type PadLike } from '../../../src/engine/ui/padNav'

const pad = (index: number, over: Partial<PadLike> = {}): PadLike => ({
  index,
  connected: true,
  mapping: 'standard',
  axes: [0, 0, 0, 0],
  buttons: [{ pressed: false }],
  ...over,
})
const pressed = { buttons: [{ pressed: true }] }

describe('which gamepad is played', () => {
  it('one the browser understands, not the first thing with sticks', () => {
    expect(pickPad([pad(0, { mapping: '', axes: [-1, 0] }), null, pad(2)], null)?.index).toBe(2)
    expect(pickPad([pad(0, { mapping: '' })], null)?.index).toBe(0)
    expect(pickPad([pad(0, { connected: false })], null)).toBeUndefined()
  })
  it('the one touched last', () => {
    expect(pickPad([pad(0), pad(1, pressed)], 0)?.index).toBe(1)
    expect(pickPad([pad(0), pad(1)], 1)?.index).toBe(1)
    expect(pickPad([pad(0, pressed), pad(1, pressed)], 1)?.index).toBe(1)
  })
})

describe('a held direction', () => {
  it('goes on after a moment, again and again', () => {
    const r = new Repeater({ after: 0.4, every: 0.1 })
    expect(r.hold('a', 0)).toBe(false)
    expect(r.hold('a', 0.3)).toBe(false)
    expect(r.hold('a', 0.41)).toBe(true)
    expect(r.hold('a', 0.45)).toBe(false)
    expect(r.hold('a', 0.52)).toBe(true)
    expect(r.hold('b', 0.6)).toBe(false)
    expect(r.hold(null, 2)).toBe(false)
    expect(r.hold(null, 9)).toBe(false)
  })
})

describe('in a window', () => {
  it('the choice gone, the nearest thing is chosen', () => {
    const box = (x: number, y: number) => ({ x, y, w: 10, h: 10 })
    expect(closestBox(box(50, 0), [box(0, 0), box(60, 0), box(50, 90)])).toBe(1)
    expect(closestBox(box(0, 0), [])).toBe(-1)
  })
  it('tabs go round', () => {
    expect(stepTab(3, 2, 1)).toBe(0)
    expect(stepTab(3, 0, -1)).toBe(2)
    expect(stepTab(3, -1, 1)).toBe(0)
    expect(stepTab(0, 0, 1)).toBe(-1)
  })
  it('typing stops at the longest allowed', () => {
    expect(typed('аб', 'в', 3)).toBe('абв')
    expect(typed('абв', 'г', 3)).toBe('абв')
    expect(typed('абв', 'г', 0)).toBe('абвг')
  })
})
