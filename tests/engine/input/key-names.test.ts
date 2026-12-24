/** What a key is called on the screen, and which of an action's keys is shown and changed. */
import { describe, expect, it } from 'vitest'
import { keyName, shownKey, withKey, withPadKey } from '../../../src/engine/input/keyNames'

describe('key names and bindings', () => {
  it('names keys and shows the one of the device in use', () => {
    expect(['KeyW', 'Digit1', 'Space', 'ArrowUp', 'Mouse0', 'Pad0', 'Pad12'].map(keyName)).toEqual(['W', '1', 'Пробел', '↑', 'ЛКМ', 'A', '✚↑'])
    expect(shownKey(['Space', 'Pad0'], 'keyboard')).toBe('Space')
    expect(shownKey(['Space', 'Pad0'], 'gamepad')).toBe('Pad0')
    expect(shownKey(['KeyC'], 'gamepad')).toBe('KeyC')
    expect(shownKey([], 'keyboard')).toBeUndefined()
  })
  it('replaces keyboard keys and keeps the pad and the mouse', () => {
    expect(withKey(['Space', 'Enter', 'Pad0'], 'KeyX')).toEqual(['KeyX', 'Pad0'])
    expect(withKey(['Mouse0'], 'KeyX')).toEqual(['KeyX', 'Mouse0'])
    expect(withPadKey(['Space', 'Pad0'], 'Pad7')).toEqual(['Space', 'Pad7'])
  })
})
