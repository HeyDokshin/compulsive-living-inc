/** The island office over an island with the real neighbours: its building, its levels, moving a home, asking to leave. */
import { signal } from '@preact/signals'
import JSON5 from 'json5'
import { h, render } from 'preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { runAction, sheetActions } from '../../../src/engine/ui/actions'
import administration, { type Desk } from '../../../src/plugins/administration'
import { OfficeWindow } from '../../../src/plugins/administration/ui'
import { t, type Entity, type InteractionContext, type PluginApi } from '../../../src/sdk'
import { nothing } from '../../helpers/fakeApi'
import { openPage } from '../../helpers/page'
import { island } from '../../helpers/storyIsland'
import catalogData from '../../../content/administration/administration.catalogs.json5?raw'
import levelData from '../../../content/administration/administration.levels.json5?raw'

const MARKER = 'administration:plot_marker'

function office() {
  const i = island()
  const pockets = new Map<string, number>()
  const bells = signal(0)
  i.services['economy:wallet'] = { bells, add: (n: number) => void (bells.value += n), spend: (n: number) => bells.value >= n && ((bells.value -= n), true) }
  const count = (id: string) => pockets.get(id) ?? 0
  i.services['items:inventory'] = {
    count: (_a: Entity, id: string) => count(id),
    give: (_a: Entity, id: string, n: number) => void pockets.set(id, count(id) + n),
    remove: (_a: Entity, id: string, n: number) => {
      const took = Math.min(n, count(id))
      pockets.set(id, count(id) - took)
      return took
    },
  }
  const letters: Array<{ from: string; text: string; gift?: { item: string; count: number } }> = []
  i.services['mail:box'] = { send: (l: (typeof letters)[number]) => void letters.push(l) }
  for (let n = 0; n < 40; n++)
    i.registry('items').register({ id: `decor:thing_${n}`, name: `Вещь ${n}`, price: 100 + n, tags: ['decor:pieces'] } as never, 'test')
  for (let n = 0; n < 10; n++)
    i.registry('items').register({ id: `decor:rare_${n}`, name: `Редкость ${n}`, price: 900, tags: ['decor:pieces', 'decor:rare'] } as never, 'test')
  i.registry('items').register({ id: 'house:wall_a', name: 'Обои', price: 50, tags: ['house:finishes', 'house:wallpapers'] } as never, 'test')
  i.registry('items').register({ id: 'expeditions:ticket', name: 'Билет', price: 2500, tags: ['expeditions:tickets'] } as never, 'test')
  i.load(administration)
  for (const c of (JSON5.parse(catalogData) as { entries: Array<{ id: string }> }).entries) i.registry('administration:catalogs').register(c as never, 'test')
  for (const l of (JSON5.parse(levelData) as { entries: Array<{ id: string }> }).entries) i.registry('administration:levels').register(l as never, 'test')
  i.start()
  const desk = () => i.services['administration:desk'] as Desk
  const buildings = () => [...i.entities].filter((e) => e.office)
  const home = (id: string) => [...i.entities].find((e) => e.villagerHome?.id === id)!
  const use = (x: number, z: number) =>
    i.act('administration:move_home', { actor: i.player, x, z, y: 4, entities: [], held: MARKER } as Partial<InteractionContext>)
  const levels = () => desk().levels()
  return { i, desk, buildings, home, use, pockets, bells, levels, letters, residents: () => i.bond().ids() }
}

describe('the office building', () => {
  it('stands on a new island, once', () => {
    const { i, buildings } = office()
    expect(buildings()).toHaveLength(1)
    expect(buildings()[0]!.blocker).toMatchObject({ w: 7, d: 6 })
    i.reload()
    expect(buildings()).toHaveLength(1)
  })
})

describe('the office’s own levels', () => {
  it('shows what the next level wants before anything is brought', () => {
    const { desk } = office()
    expect(desk().state.value.level).toBe(1)
    expect(desk().next()).toMatchObject({ level: 2, soon: false })
    expect(desk().next()!.bells).toBeGreaterThan(0)
    expect(desk().next()!.items.length).toBeGreaterThan(0)
  })

  it('takes what the player has, in parts, and grows when all is brought', () => {
    const { i, desk, bells, pockets } = office()
    const want = desk().next()!
    const grown: number[] = []
    i.events.on('administration:level', ({ level }) => void grown.push(level))
    bells.value = want.bells - 100
    expect(desk().bring({ bells: want.bells })).toBe(want.bells - 100)
    expect(bells.value).toBe(0)
    bells.value = 5000
    expect(desk().bring({ bells: want.bells })).toBe(100)
    expect(bells.value).toBe(4900)
    for (const it of want.items) {
      pockets.set(it.item, it.count + 3)
      expect(desk().bring({ item: it.item, count: it.count + 3 })).toBe(it.count)
      expect(pockets.get(it.item)).toBe(3)
    }
    expect(desk().state.value).toMatchObject({ level: 2, fund: { bells: 0, items: {} } })
    expect(grown).toEqual([2])
  })

  it('at the fifth level there is nothing more to bring', () => {
    const { i, desk, bells } = office()
    i.commands.office!(['level', '5'])
    expect(desk().next()).toBeNull()
    bells.value = 99999
    expect(desk().bring({ bells: 1000 })).toBe(0)
    expect(bells.value).toBe(99999)
  })

  it('is kept with the island', () => {
    const { i, desk, bells } = office()
    bells.value = 700
    desk().bring({ bells: 700 })
    i.reload()
    expect(desk().state.value).toMatchObject({ level: 1, fund: { bells: 700 } })
  })
})

describe('moving a home with the plot marker', () => {
  it('the marker is given for one neighbour at a time', () => {
    const { desk, residents, pockets } = office()
    const [a, b] = residents() as [string, string]
    expect(desk().marker(a)).toBe(true)
    expect(desk().marker(b)).toBe(true)
    expect(pockets.get(MARKER)).toBe(1)
    expect(desk().state.value.marker).toBe(b)
    expect(desk().marker('villagers:nobody')).toBe(false)
  })

  it('the home moves to the plot marked, for whistles, and the marker is used up', () => {
    const { desk, residents, home, use, bells, pockets } = office()
    const who = residents()[0]!
    desk().marker(who)
    bells.value = 5000
    expect(use(72, 22)).toBe(true)
    expect([home(who).transform!.x, home(who).transform!.z]).toEqual([72, 22])
    expect(bells.value).toBe(5000 - desk().moveCost)
    expect(pockets.get(MARKER)).toBe(0)
    expect(desk().state.value.marker).toBeNull()
  })

  it('a plot that doesn’t fit, or too few whistles, moves nothing and takes nothing', () => {
    const { i, desk, residents, home, use, bells, pockets } = office()
    const who = residents()[0]!
    const was = { ...home(who).transform! }
    desk().marker(who)
    bells.value = desk().moveCost - 1
    expect(use(72, 22)).toBe(false)
    bells.value = 5000
    ;(i.api.placement as { relax: () => null }).relax = () => null
    expect(use(72, 22)).toBe(false)
    expect(home(who).transform).toEqual(was)
    expect(bells.value).toBe(5000)
    expect(pockets.get(MARKER)).toBe(1)
  })
})

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

/** The window on a page: its buttons by what they say (or are called), the actions under it. */
async function opened(o: ReturnType<typeof office>) {
  const api = new Proxy({ ...o.i.api } as object, { get: (a, k) => (k in a ? a[k as never] : nothing) }) as unknown as PluginApi
  const page = openPage()
  const settle = () => page.wait(50)
  render(h(OfficeWindow, { api, desk: o.desk() }), page.parent)
  await settle()
  const buttons = (text: string) => page.body.all('button').filter((b) => `${b.text} ${b.getAttribute('aria-label') ?? ''}`.includes(t(text)))
  return {
    text: () => page.body.text,
    all: (attr: string) => page.body.all('button').flatMap((b) => b.getAttribute(attr) ?? []),
    can: () => sheetActions.value.map((a) => a.label),
    /** A press of a mouse: over it first, which chooses it. */
    press: async (text: string) => {
      buttons(text)[0]!.focus()
      page.send('focus', buttons(text)[0]!)
      await settle()
      page.send('click', buttons(text)[0]!)
      await settle()
    },
    pressAt: async (attr: string, value: string) => {
      page.send(
        'click',
        page.body.all('button').find((b) => b.getAttribute(attr) === value)!,
      )
      await settle()
    },
    key: async (code: string) => {
      runAction(code)
      await settle()
    },
  }
}

describe('the window', () => {
  it('asks again before a neighbour is told to move away', async () => {
    const o = office()
    const w = await opened(o)
    const who = o.residents()[0]!
    const leaving = () => (o.i.services['villagers:office'] as { leaving(id: string): number }).leaving(who)
    expect(w.can()).toEqual([t('ad.people.move'), t('ad.people.ask')])
    await w.key('KeyF')
    expect(leaving()).toBe(-1)
    await w.press('ad.confirm.no')
    expect(leaving()).toBe(-1)
    await w.key('Pad2')
    await w.press('ad.confirm.yes')
    expect(leaving()).toBeGreaterThan(0)
    expect(w.can()).toContain(t('ad.people.keep'))
    await w.key('KeyF')
    expect(leaving()).toBe(-1)
  })

  it('offers buildings from the second level only', async () => {
    const o = office()
    const w = await opened(o)
    await w.press('ad.tab.buildings')
    expect(w.text()).toContain(t('ad.buildings.locked'))
    o.i.commands.office!(['level', '2'])
    await w.press('ad.tab.people')
    await w.press('ad.tab.buildings')
    expect(w.text()).not.toContain(t('ad.buildings.locked'))
  })

  it('shows what each level opens, and takes what is brought for the next', async () => {
    const o = office()
    o.bells.value = 500
    const w = await opened(o)
    await w.press('ad.tab.growth')
    expect(w.text()).toContain(t('ad.opens.2'))
    expect(w.can()).toEqual([t('ad.growth.give')])
    await w.press('ad.whistles')
    expect(o.desk().state.value.fund.bells).toBe(500)
    expect(w.can()).toEqual([]) // nothing more to give of it
  })
})

describe('the catalogue', () => {
  const page = (o: ReturnType<typeof office>, id: string) =>
    o
      .desk()
      .catalog()
      .find((c) => c.def.id === id)

  it('is closed below the third level; opens with twelve things and four special ones, then twice as many and the wallpaper', () => {
    const o = office()
    expect(o.desk().catalog()).toEqual([])
    o.i.commands.office!(['level', '3'])
    expect(page(o, 'administration:furniture')!.goods).toHaveLength(12)
    expect(page(o, 'administration:special')!.goods).toHaveLength(4)
    expect(page(o, 'administration:wallpapers')).toBeUndefined()
    const before = page(o, 'administration:furniture')!.goods.map((g) => g.id)
    o.i.commands.office!(['level', '4'])
    expect(page(o, 'administration:furniture')!.goods).toHaveLength(24)
    expect(
      page(o, 'administration:furniture')!
        .goods.map((g) => g.id)
        .slice(0, 12),
    ).toEqual(before)
    expect(page(o, 'administration:special')!.goods).toHaveLength(8)
    expect(page(o, 'administration:wallpapers')!.goods.map((g) => g.id)).toEqual(['house:wall_a'])
    expect(page(o, 'administration:tickets')!.goods).toEqual([{ id: 'expeditions:ticket', price: 2500 }])
    // (furniture has no rare things among it)
    expect(page(o, 'administration:furniture')!.goods.every((g) => !g.id.startsWith('decor:rare'))).toBe(true)
  })

  it('an order is paid for at once and comes by letter the next morning, once', () => {
    const o = office()
    o.i.commands.office!(['level', '3'])
    o.letters.length = 0
    o.i.day(5)
    const good = page(o, 'administration:furniture')!.goods[0]!
    o.bells.value = good.price + 10
    expect(o.desk().order(good.id)).toBe('ok')
    expect(o.bells.value).toBe(10)
    expect(o.desk().order(good.id)).toBe('poor')
    expect(o.desk().state.value.orders).toHaveLength(1)
    expect(o.letters).toHaveLength(0)
    o.i.day(6)
    expect(o.letters.map((l) => l.gift)).toEqual([{ item: good.id, count: 1 }])
    expect(o.desk().state.value.orders).toEqual([])
    o.i.reload()
    o.i.day(7)
    expect(o.letters).toHaveLength(1)
  })

  it('takes no order for what is not in it', () => {
    const o = office()
    o.i.commands.office!(['level', '3'])
    o.bells.value = 99999
    expect(o.desk().order('house:wall_a')).toBe('closed')
    expect(o.desk().order('decor:nothing')).toBe('closed')
    expect(o.bells.value).toBe(99999)
  })
})

describe('the big shovel', () => {
  it('comes by letter with the third level, once; the shop holds it back until then', () => {
    const o = office()
    const withheld = () => o.i.hooks.run('shop:withheld', false, { item: 'landscaping:big_shovel' })
    expect(withheld()).toBe(true)
    expect(o.i.hooks.run('shop:withheld', false, { item: 'core:shovel' })).toBe(false)
    const want = o.desk().next()!
    o.bells.value = want.bells
    o.desk().bring({ bells: want.bells })
    for (const it of want.items) {
      o.pockets.set(it.item, it.count)
      o.desk().bring({ item: it.item, count: it.count })
    }
    expect(o.desk().state.value.level).toBe(2)
    expect(o.letters).toHaveLength(0)
    const next = o.desk().next()!
    o.bells.value = next.bells
    o.desk().bring({ bells: next.bells })
    for (const it of next.items) {
      o.pockets.set(it.item, it.count)
      o.desk().bring({ item: it.item, count: it.count })
    }
    expect(o.desk().state.value).toMatchObject({ level: 3, shovel: true })
    expect(o.letters.map((l) => l.gift)).toEqual([{ item: 'landscaping:big_shovel', count: 1 }])
    expect(withheld()).toBe(false)
    o.i.reload()
    expect(o.letters).toHaveLength(1)
  })

  it('is not sent again to one who has it already', () => {
    const o = office()
    o.pockets.set('landscaping:big_shovel', 1)
    o.i.commands.office!(['level', '3'])
    expect(o.letters).toHaveLength(0)
    expect(o.desk().state.value.shovel).toBe(true)
  })
})

describe('the catalogue in the window', () => {
  it('is locked until the third level, then orders with a press', async () => {
    const o = office()
    const w = await opened(o)
    await w.press('ad.tab.catalog')
    expect(w.text()).toContain(t('ad.catalog.locked'))
    o.i.commands.office!(['level', '3'])
    o.bells.value = 99999
    await w.press('ad.tab.people')
    await w.press('ad.tab.catalog')
    const pages = o.desk().catalog()
    expect(pages.map((c) => c.def.id)).toEqual(['administration:furniture', 'administration:special'])
    for (const c of pages) expect(w.text()).toContain(t(c.def.title))
    await w.press('Вещь')
    expect(o.desk().state.value.orders).toHaveLength(1)
    expect(o.bells.value).toBeLessThan(99999)
  })
})

describe('the home computer', () => {
  it('comes by letter with the fifth level, once', () => {
    const o = office()
    o.pockets.set('landscaping:big_shovel', 1)
    o.i.commands.office!(['level', '4'])
    expect(o.letters).toHaveLength(0)
    o.i.commands.office!(['level', '5'])
    expect(o.letters.map((l) => l.gift)).toEqual([{ item: 'decor:computer_white', count: 1 }])
    expect(o.desk().state.value.computer).toBe(true)
    o.i.reload()
    o.i.commands.office!(['level', '5'])
    expect(o.letters).toHaveLength(1)
  })
})

describe('a house for a neighbour', () => {
  const tents = (o: ReturnType<typeof office>) => o.i.services['villagers:office'] as { inTent(id: string): boolean }

  it('is built over their tent from the second level, for whistles and things, once', () => {
    const o = office()
    const who = o.residents()[0]!
    const cost = o.desk().homeCost
    expect(tents(o).inTent(who)).toBe(true)
    o.bells.value = cost.bells
    for (const it of cost.items) o.pockets.set(it.item, it.count)
    expect(o.desk().buildHome(who)).toBe('locked')
    o.i.commands.office!(['level', '2'])
    expect(o.desk().buildHome(who)).toBe('ok')
    expect(tents(o).inTent(who)).toBe(false)
    expect(o.bells.value).toBe(0)
    for (const it of cost.items) expect(o.pockets.get(it.item)).toBe(0)
    expect(o.desk().buildHome(who)).toBe('built')
  })

  it('takes nothing when the house cannot be built after all', () => {
    const o = office()
    const who = o.residents()[0]!
    const cost = o.desk().homeCost
    o.i.commands.office!(['level', '2'])
    o.bells.value = cost.bells
    for (const it of cost.items) o.pockets.set(it.item, it.count)
    o.i.services['villagers:office'] = { ...(o.i.services['villagers:office'] as object), build: () => false }
    expect(o.desk().buildHome(who)).toBe('locked')
    expect(o.bells.value).toBe(cost.bells)
    for (const it of cost.items) expect(o.pockets.get(it.item)).toBe(it.count)
  })

  it('takes nothing when there is not all of the price', () => {
    const o = office()
    const who = o.residents()[0]!
    const cost = o.desk().homeCost
    o.i.commands.office!(['level', '2'])
    o.bells.value = cost.bells - 1
    for (const it of cost.items) o.pockets.set(it.item, it.count)
    expect(o.desk().buildHome(who)).toBe('poor')
    o.bells.value = cost.bells
    o.pockets.set(cost.items[0]!.item, cost.items[0]!.count - 1)
    expect(o.desk().buildHome(who)).toBe('short')
    expect(o.bells.value).toBe(cost.bells)
    expect(tents(o).inTent(who)).toBe(true)
  })
})

describe('rooms of the house in the window', () => {
  it('lists each room with the sides a wing may go on, and orders the one pressed', async () => {
    const o = office()
    const asked: string[] = []
    const cost = { bells: 12000, items: [{ item: 'core:wood', count: 15 }] }
    o.i.services['house:works'] = {
      next: () => null,
      order: () => 'ok',
      cellar: () => ({ w: 8, d: 8, cost: 25000 }),
      dig: () => (asked.push('dig'), 'ok'),
      rooms: () => [
        {
          id: 'house:home',
          name: 'Зал',
          w: 8,
          d: 8,
          cost,
          sides: [
            { side: 'left', may: 'ok' },
            { side: 'right', may: 'most' },
            { side: 'back', may: 'ok' },
          ],
        },
      ],
      extend: (room: string, side: string) => (asked.push(`${room} ${side}`), 'ok'),
      sideRooms: () => [
        { side: 'left', id: 'house:room_left', name: 'Комната слева', may: 'built', cost: { bells: 30000, items: [] } },
        { side: 'right', id: 'house:room_right', name: 'Комната справа', may: 'ok', cost: { bells: 30000, items: [] } },
        { side: 'back', id: 'house:room_back', name: 'Комната сзади', may: 'ok', cost: { bells: 30000, items: [] } },
      ],
      addRoom: (side: string) => (asked.push(`room ${side}`), 'ok'),
    }
    o.i.commands.office!(['level', '2'])
    const w = await opened(o)
    await w.press('ad.tab.buildings')
    expect(w.text()).toContain('Зал')
    // the side that has its wing offers no button
    expect(w.all('data-side')).toEqual(['left', 'back'])
    await w.press('Подвал')
    await w.pressAt('data-side', 'back')
    expect(asked).toEqual(['dig', 'house:home back'])
    expect(w.text()).toContain(t('ad.rooms.ok', { name: 'Зал' }))
    // a separate room: only the sides that have none
    expect(w.all('data-add-room')).toEqual(['right', 'back'])
    await w.pressAt('data-add-room', 'back')
    expect(asked.at(-1)).toBe('room back')
    expect(w.text()).toContain(t('ad.newroom.ok'))
  })
})
