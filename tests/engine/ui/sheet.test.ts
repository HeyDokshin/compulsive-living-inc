import { h, render } from 'preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GLASS_STRIDE, packGlass } from '../../../src/engine/render/glassShapes'
import { lookAction, runAction, sheetActions, useActions, yes, type SheetAction } from '../../../src/engine/ui/actions'
import { Field, Row, Tile } from '../../../src/engine/ui/kit'
import { Stepper } from '../../../src/engine/ui/parts'
import { Steps } from '../../../src/engine/ui/Steps'
import { UiHost, type WindowDef } from '../../../src/engine/ui/UiHost'
import { Acts } from '../../../src/engine/ui/Sheet'
import { mount, walk } from '../../helpers/component'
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

describe('the button that says yes', () => {
  const words = (list: SheetAction[], at: typeof yes.value) => {
    const page = openPage()
    yes.value = at
    render(h(Acts, { list }), page.parent)
    const said = page.body.all('.cl-act').map((a) => a.attrs['data-of'] + (a.attrs['data-hint'] ? '?' : ''))
    render(null, page.parent)
    yes.value = 'use'
    return said
  }
  const buy: SheetAction = { button: 'go', label: 'Buy' }

  it('is named for what it does where the focus is, and not shown where it does nothing', () => {
    expect(words([buy], 'use')).toEqual(['go'])
    expect(words([buy], 'press')).toEqual(['go?'])
    expect(words([], 'use')).toEqual([])
    expect(words([buy], '')).toEqual([])
    expect(words([{ ...buy, any: true }], 'press')).toEqual(['go'])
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

describe('a sheet with a number or a thing to turn', () => {
  it('leaves the ways it does not take to the choice, takes the arrows when there is none, and the right stick', async () => {
    const page = openPage()
    const did: unknown[] = []
    const Sheet = ({ alone }: { alone: boolean }) => {
      useActions([
        alone
          ? { button: 'pad', label: 'Turn', arrows: true, turn: (dir) => void did.push(dir), look: (x, y, dt) => void did.push([x, y, dt]) }
          : { button: 'pad', label: 'How many', turn: (dir) => (dir === 'up' || dir === 'down' ? false : void did.push(dir)) },
      ])
      return null
    }
    render(h(Sheet, { alone: false }), page.parent)
    await page.wait(50)
    expect(['Pad14', 'Pad12', 'ArrowLeft'].map(runAction)).toEqual([true, false, false])
    expect(lookAction(1, 0, 0.1)).toBe(false) // (the right stick scrolls)
    render(h(Sheet, { alone: true }), page.parent)
    await page.wait(50)
    expect(['ArrowLeft', 'StickUp'].map(runAction)).toEqual([true, true])
    expect(lookAction(0.5, 0, 0.1)).toBe(true)
    expect(lookAction(0, 0, 0.1)).toBe(true) // taken, though it rests: nothing scrolls under the thing
    expect(did).toEqual(['left', 'left', 'up', [0.5, 0, 0.1]])
    render(null, page.parent)
  })

  it('a stepper counts within its bounds', () => {
    const seen: number[] = []
    const vnode = (value: number) => h(Stepper, { value, max: 3, label: 'How many', onChange: (n: number) => void seen.push(n) })
    const press = (tree: ReturnType<typeof vnode>, i: number) => {
      const buttons = [...walk(mount(Stepper, tree.props as never).render())].filter((v) => v.type === 'button')
      ;(buttons[i]!.props.onClick as () => void)()
    }
    press(vnode(2), 0)
    press(vnode(2), 1)
    press(vnode(3), 1)
    press(vnode(1), 0)
    expect(seen).toEqual([1, 3])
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

it('with steps beside the list, the button under a window uses the thing chosen in the list, not the step', async () => {
  const page = openPage()
  const host = new UiHost()
  const gave = vi.fn()
  const Stage = () => {
    useActions([{ button: 'go', label: 'Give' }])
    return [h(Steps, { of: [{ label: 'Boards', state: 'now' }] }), h(Row, { icon: '', name: 'Shell', chosen: true, onChoose: () => {}, onUse: gave })]
  }
  host.window({ id: 't:w', title: 'Pier', component: Stage as never }, 'test')
  host.mount(page.parent)
  host.open('t:w')
  await page.wait(400)
  page.send('click', page.body.all('[data-of="go"]')[0]!)
  expect(gave).toHaveBeenCalledTimes(1)
  host.dispose()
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
