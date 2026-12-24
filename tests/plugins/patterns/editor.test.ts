/** Drawing in the pattern editor: a quick stroke keeps every cell it went over. */
import { describe, expect, it } from 'vitest'
import type { Desk } from '../../../src/plugins/patterns'
import { Editor } from '../../../src/plugins/patterns/ui'
import { mount, walk } from '../../helpers/component'

type Cell = { props: { onPointerDown(e: object): void; onPointerEnter(): void; style: { background: string } } }

describe('the pattern editor', () => {
  it('a stroke paints every cell the pointer went over, however fast', () => {
    const desk = { saved: { value: [] }, list: () => [], keep: () => 'kept', drop: () => {}, max: 4 } as unknown as Desk
    const win = mount(Editor, { desk })
    const cells = () => [...walk(win.render())].filter((v) => typeof v.props.onPointerEnter === 'function') as unknown as Cell[]
    const inked = () =>
      cells()
        .map((c, i) => (c.props.style.background === 'var(--ui-text)' ? i : -1))
        .filter((i) => i >= 0)
    cells()[0]!.props.onPointerDown({ currentTarget: {}, pointerId: 1 })
    // two cells entered before the editor is drawn again
    const now = cells()
    now[1]!.props.onPointerEnter()
    now[2]!.props.onPointerEnter()
    expect(inked()).toEqual([0, 1, 2])
  })
})
