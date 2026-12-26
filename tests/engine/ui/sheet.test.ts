import { h, render } from 'preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GLASS_STRIDE, packGlass } from '../../../src/engine/render/glassShapes'
import { runAction, sheetActions, useActions } from '../../../src/engine/ui/actions'
import { Row } from '../../../src/engine/ui/Sheet'
import { openPage } from '../../helpers/page'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

describe('what can be done in a sheet', () => {
  it('goes by its gamepad button and its key, always as the component is now, and leaves with it', async () => {
    const page = openPage()
    const did = vi.fn()
    const Thing = ({ n }: { n: number }) => {
      useActions([{ button: 'go', label: 'Buy' }, false, { button: 'x', label: 'Like', key: 'KeyF', run: () => did(n) }])
      return null
    }
    render(h(Thing, { n: 1 }), page.parent)
    await page.wait(50)
    const bar = sheetActions.value
    expect(bar.map((a) => a.label)).toEqual(['Buy', 'Like'])
    render(h(Thing, { n: 2 }), page.parent)
    await page.wait(50)
    expect(sheetActions.value).toBe(bar) // the same words: the bar is not drawn again
    expect([runAction('Pad2'), runAction('KeyF')]).toEqual([true, true])
    expect(did.mock.calls).toEqual([[2], [2]])
    expect(runAction('Pad1')).toBe(false) // pressing the chosen thing is the window's own work
    render(null, page.parent)
    await page.wait(50)
    expect(sheetActions.value).toEqual([])
    expect(runAction('KeyF')).toBe(false)
  })
})

describe('a row', () => {
  it('is used by a press once it is chosen: a finger chooses first', async () => {
    const page = openPage()
    const used = vi.fn()
    const show = (chosen: boolean) => render(h(Row, { icon: '', name: 'a', chosen, onChoose: () => show(true), onUse: used }), page.parent)
    show(false)
    const row = page.body.all('button')[0]!
    page.send('pointerdown', row)
    page.send('focus', row)
    expect(row.getAttribute('aria-current')).toBe('true')
    page.send('click', row)
    expect(used).not.toHaveBeenCalled()
    page.send('pointerdown', row)
    page.send('click', row)
    expect(used).toHaveBeenCalledTimes(1)
    page.send('click', row) // Enter, a gamepad: no pointer
    expect(used).toHaveBeenCalledTimes(2)
  })
})

it('a window’s glass is told from the HUD’s', () => {
  const out = new Float32Array(GLASS_STRIDE * 2)
  const view = { left: 0, top: 0, scaleX: 1, scaleY: 1, width: 400, height: 300 }
  packGlass(out, 0, 0, 0, 50, 50, 4, 1, 0, view)
  packGlass(out, 1, 0, 0, 50, 50, 4, 1, 0, view, true)
  expect([out[7], out[GLASS_STRIDE + 7]]).toEqual([0, 1])
})
