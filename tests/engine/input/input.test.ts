import { afterEach, describe, expect, it } from 'vitest'
import { Input } from '../../../src/engine/input/Input'

type Mods = { meta?: boolean; ctrl?: boolean; alt?: boolean; repeat?: boolean }
/** A keydown (or keyup) as the browser sends it (Node has events, not keyboards). */
const key = (code: string, k: string, mods: Mods = {}, type = 'keydown') =>
  Object.assign(new Event(type, { cancelable: true }), {
    code,
    key: k,
    metaKey: !!mods.meta,
    ctrlKey: !!mods.ctrl,
    altKey: !!mods.alt,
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

  it('a shortcut on a key the game listens to runs no action and is left to the browser', () => {
    const input = attached()
    const got: string[] = []
    input.define('cycle', ['KeyR'], 'test')
    input.on('cycle', () => got.push('cycle'))
    for (const mods of [{ meta: true }, { ctrl: true }, { alt: true }]) {
      const e = key('KeyR', 'r', mods)
      g.window!.dispatchEvent(e)
      expect(e.defaultPrevented).toBe(false)
      expect(input.isDown('cycle')).toBe(false)
    }
    expect(got).toEqual([])
    g.window!.dispatchEvent(key('KeyR', 'r'))
    expect(got).toEqual(['cycle'])
    input.dispose()
  })

  it('a modifier the player gave to an action makes no shortcuts: one runs with Ctrl and walks', () => {
    const input = attached()
    input.define('run', ['Space'], 'test')
    input.setBindings({ run: ['ControlLeft'] })
    g.window!.dispatchEvent(key('ControlLeft', 'Control', { ctrl: true }))
    const w = key('KeyW', 'w', { ctrl: true })
    g.window!.dispatchEvent(w)
    expect([input.isDown('run'), input.isDown('up'), w.defaultPrevented]).toEqual([true, true, true])
    // the others stay the system's
    g.window!.dispatchEvent(key('KeyW', 'w', {}, 'keyup'))
    g.window!.dispatchEvent(key('KeyW', 'w', { ctrl: true, meta: true }))
    expect(input.isDown('up')).toBe(false)
    input.dispose()
  })

  it('macOS sends no keyup under Cmd: letting Cmd go lets the keys go, not the mouse', () => {
    const input = attached()
    input.define('click', ['Mouse0'], 'test')
    const canvas = new EventTarget()
    input.dispose()
    input.attach(canvas as unknown as HTMLElement)
    canvas.dispatchEvent(Object.assign(new Event('mousedown'), { button: 0, clientX: 0, clientY: 0 }))
    g.window!.dispatchEvent(key('KeyW', 'w'))
    g.window!.dispatchEvent(key('MetaLeft', 'Meta', { meta: true }))
    expect(input.isDown('up')).toBe(true)
    // (W is let go here, and nobody is told)
    g.window!.dispatchEvent(key('MetaLeft', 'Meta', {}, 'keyup'))
    expect(input.isDown('up')).toBe(false)
    expect(input.isDown('click')).toBe(true)
    input.dispose()
  })

  it('a key held since before the game was listening is held, not pressed anew', () => {
    const input = attached()
    const got: string[] = []
    input.define('use', ['Enter'], 'test')
    input.on('use', () => got.push('use'))
    // the window took the first Enter (and closed); these are its repeats
    const e = key('Enter', 'Enter', { repeat: true })
    g.window!.dispatchEvent(e)
    expect(e.defaultPrevented).toBe(true)
    expect(got).toEqual([])
    expect(input.wasPressed('use')).toBe(false)
    // an arrow held while a window closed walks on
    g.window!.dispatchEvent(key('ArrowUp', 'ArrowUp', { repeat: true }))
    expect(input.isDown('up')).toBe(true)
    // let go and pressed: a press like any other
    g.window!.dispatchEvent(key('Enter', 'Enter', {}, 'keyup'))
    g.window!.dispatchEvent(key('Enter', 'Enter'))
    expect(got).toEqual(['use'])
    input.dispose()
  })
})
