/** Three answers on screen (HEY-163): the buttons of a question are drawn alike, and a long answer wraps. */
import { describe, expect, it } from 'vitest'

describe('three answers on screen (HEY-163)', () => {
  it('draws all three answer buttons alike, the usual menu marks the first', async () => {
    const { Choices } = await import('../../../src/engine/ui/components')
    const items: Array<[string, () => void]> = [
      ['a', () => {}],
      ['b', () => {}],
      ['c', () => {}],
    ]
    const secondary = (even: boolean) =>
      (Choices({ items, even }) as unknown as { props: { children: Array<{ props: { secondary: boolean } }> } }).props.children.map((b) => b.props.secondary)
    expect(secondary(true)).toEqual([true, true, true])
    expect(secondary(false)).toEqual([false, true, true])
  })

  it('wraps a long answer inside the screen', async () => {
    const { UI_CSS } = await import('../../../src/engine/ui/theme')
    const rule = /\.cl-choices \.cl-btn \{([^}]*)\}/.exec(UI_CSS)?.[1] ?? ''
    expect(rule).toMatch(/overflow-wrap:\s*anywhere/)
    expect(rule).toMatch(/max-width:\s*100%/)
    expect(rule).not.toMatch(/white-space:\s*nowrap/)
  })
})
