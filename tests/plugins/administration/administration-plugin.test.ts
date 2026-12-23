/** The island office over an island with the real neighbours: its building, its levels, moving a home, asking to leave. */
import { signal } from '@preact/signals'
import JSON5 from 'json5'
import { describe, expect, it } from 'vitest'
import administration, { type Desk } from '../../../src/plugins/administration'
import { OfficeWindow } from '../../../src/plugins/administration/ui'
import { t, type Entity, type InteractionContext, type PluginApi } from '../../../src/sdk'
import { mount, walk } from '../../helpers/component'
import { nothing } from '../../helpers/fakeApi'
import { island } from '../../helpers/storyIsland'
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
  i.load(administration)
  for (const l of (JSON5.parse(levelData) as { entries: Array<{ id: string }> }).entries) i.registry('administration:levels').register(l as never, 'test')
  i.start()
  const desk = () => i.services['administration:desk'] as Desk
  const buildings = () => [...i.entities].filter((e) => e.office)
  const home = (id: string) => [...i.entities].find((e) => e.villagerHome?.id === id)!
  const use = (x: number, z: number) =>
    i.act('administration:move_home', { actor: i.player, x, z, y: 4, entities: [], held: MARKER } as Partial<InteractionContext>)
  const levels = () => desk().levels()
  return { i, desk, buildings, home, use, pockets, bells, levels, residents: () => i.bond().ids() }
}

describe('the office building', () => {
  it('stands on a new island, once', () => {
    const { i, buildings } = office()
    expect(buildings()).toHaveLength(1)
    expect(buildings()[0]!.blocker).toMatchObject({ w: 4, d: 4 })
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

  it('a level not in the game yet takes nothing', () => {
    const { i, desk, bells } = office()
    i.commands.office!(['level', '2'])
    expect(desk().next()).toMatchObject({ level: 3, soon: true })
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

describe('the window', () => {
  const opened = (o: ReturnType<typeof office>) => {
    const api = new Proxy({ ...o.i.api } as object, { get: (o, k) => (k in o ? o[k as never] : nothing) }) as unknown as PluginApi
    const win = mount(OfficeWindow, { api, desk: o.desk() })
    const buttons = (text: string) => [...walk(win.render())].filter((v) => [v.props.children].flat().includes(t(text)))
    return { win, buttons, press: (text: string, n = 0) => (buttons(text)[n]!.props.onClick as () => void)() }
  }

  it('asks again before a neighbour is told to move away', () => {
    const o = office()
    const { win, press, buttons } = opened(o)
    const who = o.residents()[0]!
    const leaving = () => (o.i.services['villagers:office'] as { leaving(id: string): number }).leaving(who)
    press('ad.people.ask')
    expect(leaving()).toBe(-1)
    expect([...walk(win.render())].some((v) => v.props['data-confirm'] === who)).toBe(true)
    press('ad.confirm.no')
    expect(leaving()).toBe(-1)
    press('ad.people.ask')
    press('ad.confirm.yes')
    expect(leaving()).toBeGreaterThan(0)
    expect(buttons('ad.people.keep')).toHaveLength(1)
    press('ad.people.keep')
    expect(leaving()).toBe(-1)
  })

  it('offers buildings from the second level only', () => {
    const o = office()
    const { win, press } = opened(o)
    press('ad.tab.buildings')
    const texts = () => JSON.stringify([...walk(win.render())].map((v) => v.props.children))
    expect(texts()).toContain(t('ad.buildings.locked'))
    o.i.commands.office!(['level', '2'])
    expect(texts()).not.toContain(t('ad.buildings.locked'))
  })
})
