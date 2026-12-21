import { afterEach, describe, expect, it } from 'vitest'
import { Input } from '../../../src/engine/input/Input'

/** A keydown as the browser sends it (Node has events, not keyboards). */
const key = (code: string, k: string, mods: { meta?: boolean; ctrl?: boolean; repeat?: boolean } = {}) =>
  Object.assign(new Event('keydown', { cancelable: true }), {
    code,
    key: k,
    metaKey: !!mods.meta,
    ctrlKey: !!mods.ctrl,
    altKey: false,
    repeat: !!mods.repeat,
  })

const g = globalThis as unknown as { window?: EventTarget }
const had = 'window' in g
const before = g.window
afterEach(() => {
  if (had) g.window = before
  else delete g.window
})

function attached() {
  g.window = new EventTarget()
  const input = new Input()
  input.define('up', ['KeyW', 'ArrowUp'], 'test') // walking: read with isDown, nobody listens
  input.attach(new EventTarget() as unknown as HTMLElement)
  return input
}

describe('keys the game takes', () => {
  it('a walking key is taken every time, repeats too: the browser gets nothing to beep about', () => {
    const input = attached()
    for (const e of [key('KeyW', 'w'), key('KeyW', 'w', { repeat: true }), key('ArrowUp', 'ArrowUp')]) {
      g.window!.dispatchEvent(e)
      expect(e.defaultPrevented).toBe(true)
    }
    expect(input.isDown('up')).toBe(true)
    input.dispose()
  })

  it('any letter is taken, system shortcuts are not', () => {
    const input = attached()
    const letter = key('KeyJ', 'j')
    g.window!.dispatchEvent(letter)
    expect(letter.defaultPrevented).toBe(true)
    for (const e of [key('KeyR', 'r', { meta: true }), key('KeyW', 'w', { ctrl: true }), key('F5', 'F5')]) {
      g.window!.dispatchEvent(e)
      expect(e.defaultPrevented).toBe(false)
    }
    input.dispose()
  })
})
