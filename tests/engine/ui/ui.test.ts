import { describe, expect, it } from 'vitest'
import { firstOf, nextBox, yesOf, type Box } from '../../../src/engine/ui/focus'
import { isImageUrl } from '../../../src/engine/ui/Icon'
import { UiHost } from '../../../src/engine/ui/UiHost'

describe('moving around a window', () => {
  // a 3 × 2 grid of slots with a button under it on the right
  const grid: Box[] = [0, 1, 2, 3, 4, 5].map((i) => ({ x: (i % 3) * 72, y: Math.floor(i / 3) * 72, w: 64, h: 64 }))
  const button: Box = { x: 120, y: 160, w: 90, h: 36 }
  const go = (from: Box, dir: 'up' | 'down' | 'left' | 'right') => {
    const others = [...grid, button].filter((b) => b !== from)
    return others[nextBox(from, others, dir)]
  }
  it('goes to the neighbour straight ahead', () => {
    expect(go(grid[0]!, 'right')).toBe(grid[1])
    expect(go(grid[0]!, 'down')).toBe(grid[3])
    expect(go(grid[4]!, 'up')).toBe(grid[1])
    expect(go(grid[5]!, 'left')).toBe(grid[4])
    expect(go(grid[5]!, 'down')).toBe(button)
    expect(go(button, 'up')).toBe(grid[5])
  })
  it('stays when nothing is there', () => {
    expect(go(grid[2]!, 'right')).toBeUndefined()
    expect(go(grid[0]!, 'up')).toBeUndefined()
  })
})

describe('toast icons', () => {
  it('shows pictures as images and emoji as text (an emoji is no file to load)', () => {
    expect(isImageUrl('data:image/png;base64,AAAA')).toBe(true)
    expect(isImageUrl('blob:file:///x')).toBe(true)
    expect(isImageUrl('./icons/apple.png')).toBe(true)
    expect(isImageUrl('✉️')).toBe(false)
    expect(isImageUrl('🎣')).toBe(false)
  })
})

describe('UiHost', () => {
  it('gives Esc to whoever took it (photo mode) before it opens the menu', () => {
    const host = new UiHost()
    const got: string[] = []
    host.onIdleEscape = () => got.push('menu')
    let on = true
    const off = host.captureEscape(() => {
      if (!on) return false
      got.push('photo')
      on = false
      return true
    })
    host.back()
    host.back()
    off()
    on = true
    host.back()
    expect(got).toEqual(['photo', 'menu', 'menu'])
  })

  it('notifies onWindow(id, false) when an open window is disposed', () => {
    const host = new UiHost()
    const calls: Array<[string, boolean]> = []
    host.onWindow = (id, open) => calls.push([id, open])
    const off = host.window({ id: 'test:win', title: 'Test', component: () => null }, 'test')
    host.open('test:win')
    expect(host.openId.value).toBe('test:win')
    off()
    expect(host.openId.value).toBeNull()
    expect(calls).toEqual([
      ['test:win', true],
      ['test:win', false],
    ])
  })
})

describe('where the gamepad begins', () => {
  const thing = (of: Record<string, string>, aside = false) =>
    ({ getAttribute: (k: string) => of[k] ?? null, closest: () => (aside ? {} : null) }) as unknown as HTMLElement
  const [tab, first, chosen, close] = [thing({ role: 'tab' }), thing({}), thing({ 'aria-current': 'true' }), thing({}, true)]

  it('at the thing already chosen, else at the first, at a tab only when there is nothing under it', () => {
    expect(firstOf([close, tab, first, chosen])).toBe(chosen)
    expect(firstOf([close, tab, first])).toBe(first)
    expect(firstOf([close, tab])).toBe(tab)
    expect(firstOf([close])).toBeUndefined()
  })

  it('at the open tab when its page holds nothing', () => {
    expect(firstOf([tab, thing({ role: 'tab', 'aria-selected': 'true' })])?.getAttribute('aria-selected')).toBe('true')
  })
})

describe('what the button that says yes does', () => {
  const on = (of: Record<string, string>, tagName = 'BUTTON', type = '') =>
    ({
      tagName,
      type,
      isContentEditable: false,
      hasAttribute: (k: string) => k in of,
      getAttribute: (k: string) => of[k] ?? null,
      matches: () => false,
    }) as unknown as HTMLElement

  it('uses the chosen thing, presses a button, does nothing on a slider', () => {
    expect([yesOf(null), yesOf(null, true)]).toEqual(['use', 'press'])
    expect(yesOf(on({ 'aria-current': 'true' }))).toBe('use')
    expect(yesOf(on({}))).toBe('press')
    expect(yesOf(on({}, 'INPUT', 'range'))).toBe('')
    expect(yesOf(on({}, 'INPUT', 'text'))).toBe('type')
  })
})
