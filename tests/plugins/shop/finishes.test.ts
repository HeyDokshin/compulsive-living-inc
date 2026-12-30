/** The shelf of things with a quality: furniture in a finish, bought in that finish. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { finishOfDay } from '../../../src/plugins/shop/finishes'
import type { HeadlessGame } from '../../../src/engine/headless/HeadlessGame'
import { clock, headlessIsland, playerOf, reloadWith, savedOf, service } from '../../helpers/headlessIsland'

beforeEach(() => clock(2026, 5, 1))
afterEach(() => void vi.useRealTimers())

const shop = (g: HeadlessGame) => service(g, 'shop:counter')
const shelf = (g: HeadlessGame) =>
  shop(g)
    .today()
    .find((s) => s.shelf.id === 'shop:quality')?.goods ?? []
const atLevel = (g: HeadlessGame, level: number) => reloadWith(g, 'shop', { ...savedOf<object>(g, 'shop'), level })

it('a finish of the day is the same all day and one of those the shelf has', () => {
  const all = (['#111111', '#222222', '#333333'] as const).map((color) => ({ finish: { quality: 'whimsical' as const, color }, name: color, markup: 1 }))
  const days = Array.from({ length: 60 }, (_, d) => finishOfDay(all, 7, d, 'a')!)
  expect(finishOfDay(all, 7, 3, 'a')).toBe(days[3])
  expect(new Set(days).size).toBe(3)
  expect(finishOfDay(undefined, 7, 3, 'a')).toBeUndefined()
})

it('comes with the fourth level: one thing, then four, each in a quality and dearer than plain', async () => {
  const g = await headlessIsland(5)
  for (const [level, count] of [
    [3, 0],
    [4, 1],
    [5, 4],
  ] as const) {
    await atLevel(g, level)
    expect(shelf(g), `level ${level}`).toHaveLength(count)
  }
  for (let d = 0; d < 30; d++) {
    const ids = shop(g)
      .today()
      .flatMap((s) => s.goods.map((x) => x.id))
    expect(new Set(ids).size, 'a thing is on one shelf only').toBe(ids.length)
    for (const x of shelf(g)) {
      expect(x.finish!.quality).not.toBe('normal')
      expect(x.price).toBeGreaterThan((g.registries.get('items').get(x.id) as { price?: number }).price! * 1.2)
      expect(shop(g).nameOf(x.id)).toContain(x.look)
    }
    g.days(1)
  }
}, 120_000)

it('is put into the pockets in the finish it was shown in, and sold once a day', async () => {
  const g = await headlessIsland(5)
  await atLevel(g, 4)
  const good = shelf(g)[0]!
  const wallet = service(g, 'economy:wallet')
  wallet.spend(wallet.bells.value)
  wallet.add(good.price)
  const me = playerOf(g)
  expect(shop(g).buy(me as never, good.id)).toBe('ok')
  expect(me.inventory!.slots.find((s) => s?.id === good.id)?.finish).toEqual(good.finish)
  expect(wallet.bells.value).toBe(0)
  expect(shelf(g)[0]!.left).toBe(0)
}, 60_000)
