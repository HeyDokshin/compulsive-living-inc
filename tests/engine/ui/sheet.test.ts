import { h, render } from 'preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GLASS_STRIDE, packGlass } from '../../../src/engine/render/glassShapes'
import { runAction, sheetActions, useActions } from '../../../src/engine/ui/actions'
import { Field, Row, Tile } from '../../../src/engine/ui/kit'
import { UiHost, type WindowDef } from '../../../src/engine/ui/UiHost'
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

describe('the d-pad’s own', () => {
  it('is turned by the d-pad and the page keys; without it they are not the sheet’s', async () => {
    const page = openPage()
    const turned: string[] = []
    const Months = ({ on }: { on: boolean }) => {
      useActions([on && { button: 'pad', label: 'Month', turn: (dir) => void turned.push(dir) }])
      return null
    }
    render(h(Months, { on: true }), page.parent)
    await page.wait(50)
    expect(['Pad14', 'Pad15', 'Pad12', 'Pad13', 'PageDown'].map(runAction)).toEqual([true, true, true, true, true])
    expect(turned).toEqual(['left', 'right', 'up', 'down', 'right'])
    render(h(Months, { on: false }), page.parent)
    await page.wait(50)
    expect(runAction('Pad14')).toBe(false)
    render(null, page.parent)
  })
})

describe('a window', () => {
  const open = async (def: Partial<WindowDef>) => {
    const page = openPage()
    const host = new UiHost()
    host.window({ id: 't:w', title: 'Things', component: () => h('i', null, 'inside'), ...def }, 'test')
    host.mount(page.parent)
    host.open('t:w')
    await page.wait(400)
    return { page, host, stand: page.body.all('.cl-sheet-stand')[0], back: page.body.all('[data-of="back"]')[0] }
  }

  it('stands on glass under its title unless it says otherwise, the way out written under it', async () => {
    const { page, host, stand, back } = await open({})
    expect([stand!.attrs.role, stand!.attrs['data-size'], page.body.all('.cl-heading')[0]!.text]).toEqual(['dialog', 'card', 'Things'])
    expect(back!.contains(page.body.all('.cl-sheet')[0]!)).toBe(false)
    page.send('click', back!)
    expect(host.openId.value).toBeNull()
    host.dispose()
  })

  it('that must not be left shows no way out', async () => {
    const { host, stand, back } = await open({ closable: false })
    expect([!!stand, back]).toEqual([true, undefined])
    host.dispose()
  })

  it('of the screen’s height lays out its own heading; one that draws all of itself has no sheet', async () => {
    const full = await open({ sheet: 'full' })
    expect([full.stand!.attrs['data-size'], full.page.body.all('.cl-heading')]).toEqual(['full', []])
    full.host.dispose()
    const bare = await open({ bare: true })
    expect([bare.stand, bare.page.body.all('.cl-bare').length]).toEqual([undefined, 1])
    bare.host.dispose()
  })
})

describe('a tile and a row', () => {
  it('show how far along they are, and the button that uses them only when chosen', () => {
    const page = openPage()
    for (const Thing of [Row, Tile]) {
      const show = (chosen: boolean) =>
        render(h(Thing, { icon: '', name: 'a', value: 0.5, count: '3/6', chosen, onChoose: () => {}, onUse: () => {} }), page.parent)
      show(false)
      expect([page.body.all('.cl-meter')[0]!.attrs['aria-valuenow'], page.body.all('.cl-go').length]).toEqual(['50', 0])
      show(true)
      expect([page.body.all('.cl-go').length, page.body.text]).toEqual([1, expect.stringContaining('3/6')])
      render(null, page.parent)
    }
  })
})

it('the words of a form’s line press its control, unless there are several', () => {
  const page = openPage()
  render(h(Field, { label: 'One', children: h('input', null) }), page.parent)
  expect(page.body.childNodes[0]!.localName).toBe('label')
  render(h(Field, { label: 'Many', group: true, children: h('button', null) }), page.parent)
  expect([page.body.childNodes[0]!.localName, page.body.childNodes[0]!.attrs['aria-label']]).toEqual(['div', 'Many'])
  render(null, page.parent)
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
