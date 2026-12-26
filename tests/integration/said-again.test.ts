/** Whoever one talks to, an answer picked again is said again: typed and voiced, though the words are the same. */
import { h, render } from 'preact'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { openPage } from '../helpers/page'
import { realIsland } from '../helpers/realIsland'

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 5, 1, 12))
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

it('at the shop, in the museum, by a tourist, a festival’s guest and an artisan', async () => {
  const { game, player } = await realIsland()
  /** Talk to one who stands on the island. */
  const meet = (interaction: string, who: () => object) => () => game.interactionDefs.require(interaction).run({ actor: player, target: who() } as never)
  // (one who won't stay, whatever is asked: the island is not pretty enough yet)
  await game.commands.require('villagers:tourist').run(['come'], {} as never)
  const tourist = () => game.entities.world.entities.find((e) => e.tourist)!
  const bruno = { guest: { id: 'events:bruno', event: game.registries.get('events:calendar').ids()[0]! } }
  const talks: Array<[window: string, answer: string, begin: () => void, before?: RegExp]> = [
    ['shop:counter', 'Что на рынке?', () => game.ui.open('shop:counter')],
    ['museum:desk', 'Подарить находку', () => game.ui.open('museum:desk')],
    ['villagers:tourist', 'Позвать жить на острове', meet('villagers:tourist', tourist)],
    ['events:guest', 'Поболтать', meet('events:talk', () => bruno)],
    ['workshops:talk', 'Когда следующий урок?', () => game.ui.open('workshops:talk'), /^Начать урок/],
  ]
  vi.useFakeTimers()
  const page = openPage()
  // (the same of the lines there are, each time)
  vi.spyOn(Math, 'random').mockReturnValue(0)
  for (const [window, answer, begin, before] of talks) {
    begin()
    expect(game.ui.openId.value).toBe(window)
    render(h(game.ui.openWindow!.component, null), page.parent)
    const typing = () => page.body.all('.cl-dialogue').map((e) => 'data-typing' in e.attrs)
    const pick = async (which: RegExp | string) => {
      await page.wait(60_000)
      expect([window, typing()]).toEqual([window, [false]])
      page.send(
        'click',
        page.body.all('button').find((b) => (typeof which === 'string' ? b.text === which : which.test(b.text)))!,
      )
      await page.wait(0)
    }
    if (before) await pick(before)
    await pick(answer)
    const words = page.body.text
    await pick(answer)
    expect.soft([window, typing(), page.body.text]).toEqual([window, [true], words])
    render(null, page.parent)
    game.ui.close()
  }
}, 60_000)
