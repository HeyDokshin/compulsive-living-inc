/** What the plugins of the game put into the calendar: a year of a real island, page by page. */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { VNode } from 'preact'
import { dayOf, indexOfDay } from '../../src/shared/days'
import { clock, headlessIsland, service } from '../helpers/headlessIsland'

interface Thing {
  id: string
  name: string
  from: number
  to: number
  mark?: boolean
}
let collect: (from: number, to: number) => Thing[]
let today: number
let game: Awaited<ReturnType<typeof headlessIsland>>

beforeAll(async () => {
  clock(2026, 11, 20)
  game = await headlessIsland()
  today = game.time.now().dayIndex
  const { windows } = game.ui as unknown as { windows: { value: Map<string, { component(): VNode<{ collect: typeof collect }> }> } }
  collect = windows.value.get('calendar:month')!.component().props.collect
}, 60_000)
afterAll(() => void vi.useRealTimers())

const month = (year: number, m: number) => collect(indexOfDay(year, m, 1), indexOfDay(year, m + 1, 1) - 1)
const named = (list: Thing[], id: string) => list.filter((e) => e.id.startsWith(id))

describe('the calendar of an island', () => {
  it('has every page of a year filled, each thing once and none back to front', () => {
    for (let m = 1; m <= 12; m++) {
      const page = month(2027, m)
      expect(page.length, `month ${m}`).toBeGreaterThan(2)
      expect(new Set(page.map((e) => e.id)).size).toBe(page.length)
      expect(page.filter((e) => e.to < e.from)).toEqual([])
    }
  })

  it('shows a festival over the New Year whole, from either of its months', () => {
    for (const page of [month(2026, 12), month(2027, 1)]) {
      const [lights] = named(page, 'events:winter_lights:2')
      expect([dayOf(lights!.from), dayOf(lights!.to)].map((d) => [d.year, d.month, d.day])).toEqual([
        [2026, 12, 15],
        [2027, 1, 7],
      ])
    }
  })

  it('tells of the guest a week before, and leaves the plaza to the festival on Saturdays', () => {
    const page = month(2026, 12)
    expect(named(page, 'events:winter_lights:guest').map((e) => dayOf(e.from).day)).toEqual([8])
    expect(named(page, 'events:saturday').map((e) => dayOf(e.from).day)).toEqual([5, 12])
  })

  it('knows the seasons of the bugs (fish bite all year), the first neighbours and the weather of the next days', () => {
    const year = Array.from({ length: 12 }, (_, i) => month(2027, i + 1)).flat()
    for (const id of ['collection:bug:come', 'collection:bug:go']) expect(named(year, id).length, id).toBeGreaterThan(0)
    expect(named(year, 'seasons:').map((e) => dayOf(e.from).month)).toEqual([3, 6, 9, 12])
    const now = collect(today, today + 6)
    expect(named(now, 'villagers:moved')).toHaveLength(service(game, 'villagers:bond').ids().length)
    expect(now.filter((e) => e.mark).map((e) => e.from - today)).toEqual([0, 1, 2])
  })
})
