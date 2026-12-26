/** The real UI on a small page: windows coming and going, Escape, and buttons of the HUD that keep no focus. */
import { h } from 'preact'
import { useEffect } from 'preact/hooks'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { UiHost } from '../../../src/engine/ui/UiHost'
import { openPage, type El } from '../../helpers/page'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

function mounted() {
  const page = openPage()
  const host = new UiHost()
  /** What came (+) and went (−), in order. */
  const log: string[] = []
  const add = (id: string, tag = 'input', props: object = {}) =>
    host.window(
      {
        id,
        title: id,
        bare: true,
        component: () => {
          useEffect(() => {
            log.push(`+${id}`)
            return () => void log.push(`-${id}`)
          }, [])
          return h(tag, props)
        },
      },
      'test',
    )
  add('t:a')
  add('t:b')
  host.mount(page.parent)
  return { page, host, log, add }
}

describe('a window that closes', () => {
  it('stays as it is while it fades, choosing nothing, then goes', async () => {
    const { page, host, log } = mounted()
    host.open('t:a')
    await page.wait(50)
    const field = page.body.all('input')[0]
    host.close()
    await page.wait(50)
    expect(page.body.all('input').map((e) => e === field)).toEqual([true])
    expect(page.body.all('.leaving').map((e) => e.inert)).toEqual([true])
    await page.wait(600)
    expect(page.body.all('input')).toHaveLength(0)
    expect(log).toEqual(['+t:a', '-t:a'])
    host.dispose()
  })

  it('goes as well when another one opens meanwhile', async () => {
    const { page, host, log } = mounted()
    host.open('t:a')
    await page.wait(50)
    host.close()
    await page.wait(100)
    host.open('t:b')
    await page.wait(600)
    expect(log).toEqual(['+t:a', '+t:b', '-t:a'])
    expect(page.body.all('.cl-backdrop')).toHaveLength(1)
    host.close()
    await page.wait(600)
    expect(page.body.all('.cl-backdrop')).toHaveLength(0)
    host.dispose()
  })

  it('opened again at once is a new one, not the old one with all it had', async () => {
    const { page, host, log } = mounted()
    host.open('t:a')
    await page.wait(50)
    host.close()
    await page.wait(100)
    host.open('t:a')
    await page.wait(600)
    expect(log).toEqual(['+t:a', '-t:a', '+t:a'])
    expect(page.body.all('.cl-backdrop')).toHaveLength(1)
    expect(page.body.all('.leaving')).toHaveLength(0)
    host.dispose()
  })
})

describe('Escape', () => {
  const opened = async (tag: string, type = '') => {
    const m = mounted()
    m.add('t:field', tag, { type })
    m.host.open('t:field')
    await m.page.wait(50)
    const field = m.page.body.all(tag)[0]!
    field.focus()
    return { ...m, field, esc: (to: El) => m.page.key('Escape', 'Escape', to) }
  }

  for (const type of ['range', 'checkbox', 'color'])
    it(`closes the window from a ${type} in it`, async () => {
      const { host, field, esc } = await opened('input', type)
      esc(field)
      expect(host.openId.value).toBeNull()
      host.dispose()
    })

  for (const tag of ['input', 'textarea'])
    it(`leaves a text field first (${tag}), then the window`, async () => {
      const { page, host, field, esc } = await opened(tag, 'text')
      esc(field)
      expect(page.doc.activeElement === null).toBe(true)
      expect(host.openId.value).toBe('t:field')
      esc(page.body)
      expect(host.openId.value).toBeNull()
      host.dispose()
    })

  it('in a field that is not the game’s (the developer console) is left to it', async () => {
    const { page, host, esc } = await opened('input', 'text')
    const line = page.body.appendChild(page.doc.createElement('input'))
    line.type = 'text'
    line.focus()
    let heard = 0
    line.addEventListener('keydown', () => void heard++)
    esc(line)
    expect(heard).toBe(1)
    expect(page.doc.activeElement === line).toBe(true)
    expect(host.openId.value).toBe('t:field')
    host.dispose()
  })
})

describe('a button pressed with the mouse', () => {
  /** The mouse goes down on it (the browser gives it the focus) and up, maybe elsewhere. */
  const press = (page: ReturnType<typeof openPage>, button: El, up: El = button) => {
    button.focus()
    page.send('mouseup', up)
    return page.doc.activeElement === button
  }

  it('on the HUD keeps no focus: Space, which runs, would press it again', async () => {
    const { page, host } = mounted()
    host.slot('hud.dock', () => h('button', null), 'test')
    host.slot('hud.dock', () => h('input', null), 'test')
    await page.wait(50)
    const button = page.body.all('button')[0]!
    expect(press(page, button)).toBe(false)
    expect(press(page, button, page.body)).toBe(false) // (let go beside it: no click, the same focus)
    const field = page.body.all('input')[0]!
    field.type = 'text'
    expect(press(page, field)).toBe(true)
    host.dispose()
  })

  it('in a window keeps it: the arrows go on from there', async () => {
    const { page, host, add } = mounted()
    add('t:button', 'button')
    host.open('t:button')
    await page.wait(50)
    expect(press(page, page.body.all('button')[0]!)).toBe(true)
    host.dispose()
  })
})

describe('a press beside a window', () => {
  const beside = async () => {
    const m = mounted()
    m.host.open('t:a')
    await m.page.wait(50)
    const back = m.page.body.all('.cl-backdrop')[0]!
    // (the listener is the backdrop's)
    const down = (at: El, pointerType: string) => m.page.send('pointerdown', at, { pointerType, currentTarget: back })
    const click = (at: El) => m.page.send('click', at, { currentTarget: back })
    return { ...m, field: m.page.body.all('input')[0]!, back, down, click }
  }

  it('of a mouse closes it at once', async () => {
    const { host, field, back, down } = await beside()
    down(field, 'mouse')
    expect(host.openId.value).toBe('t:a')
    down(back, 'mouse')
    expect(host.openId.value).toBeNull()
    host.dispose()
  })

  it('of a finger closes it when lifted: its click is not left to what lies under the window', async () => {
    const { host, back, down, click } = await beside()
    click(back) // (the finger that opened it, lifted)
    down(back, 'touch')
    expect(host.openId.value).toBe('t:a')
    click(back)
    expect(host.openId.value).toBeNull()
    host.dispose()
  })
})
