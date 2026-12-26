/** The use key over a scene's lines, as they are drawn: it shows a line whole while it is typed, then goes on to the next. */
import { h, render, type VNode } from 'preact'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import scenes, { type Scenes } from '../../../src/plugins/scenes'
import { fakeControl, fakeGame, nothing } from '../../helpers/fakeApi'
import { openPage } from '../../helpers/page'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

it('goes on only from a line that is whole, whichever line of the scene it is', async () => {
  const page = openPage()
  const g = fakeGame()
  let use!: () => void
  let screen!: () => VNode
  let frame!: (ctx: { dt: number; time: number }) => void
  Object.assign(g.api, {
    control: fakeControl(),
    systems: { add: (s: { id: string; run: typeof frame }) => void (s.id === 'scene' && (frame = s.run)) },
    input: { device: { value: 'keyboard' }, on: (a: string, fn: () => void) => void (a === 'player:use' && (use = fn)), keyLabel: (a: string) => a },
    ui: { slot: (_: string, fn: () => VNode) => void (screen = fn), modalOpen: { value: false } },
    render: nothing,
  })
  g.load(scenes)
  g.player(1)
  const steps = ['Первая длинная строка', 'Вторая длинная строка', 'Третья длинная строка'].map((text) => ({ say: 'who', text }))
  g.registry('scenes:scripts').register({ id: 'test:lines', cast: { who: { name: 'S', voice: 300, speed: 0.02 } }, steps } as never, 'test')
  void (g.services['scenes:play'] as Scenes).play('test:lines')
  // (the box is clicked when a line is to be shown whole)
  const clicked = vi.fn(() => null)
  Object.assign(document, { querySelector: clicked })
  const Screen = () => screen()
  render(h(Screen, null), page.parent)
  for (const { text } of steps) {
    for (let i = 0; i < 6; i++) {
      frame({ dt: 1 / 60, time: 0 })
      await page.wait(20)
    }
    expect(page.body.text).toContain(text.slice(0, 3))
    clicked.mockClear()
    use()
    await page.wait(20)
    expect(clicked, text).toHaveBeenCalled()
    expect(page.body.text).toContain(text.slice(0, 3))
    await page.wait(1000)
    use()
  }
  render(null, page.parent)
})
