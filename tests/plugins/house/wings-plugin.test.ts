/** The house's wings as the island office orders them: a side is chosen, paid for at once, and the room is bigger. */
import { signal } from '@preact/signals'
import JSON5 from 'json5'
import { describe, expect, it } from 'vitest'
import house, { ATTIC, BASEMENT, HOME } from '../../../src/plugins/house'
import type { Entity, Services } from '../../../src/sdk'
import { fakeGame } from '../../helpers/fakeApi'
import levelData from '../../../content/house/house.levels.json5?raw'

type Saver = { version: number; save(): unknown; load(d: unknown): void }

function home(level = 1, basement = false) {
  const g = fakeGame()
  const savers: Saver[] = []
  const pockets = new Map<string, number>()
  const bells = signal(0)
  const count = (id: string) => pockets.get(id) ?? 0
  Object.assign(g.api, {
    save: { hasData: true, register: (s: Saver) => void savers.push(s) },
    config: { define: (s: { parse(v: unknown): unknown }) => s.parse({}), onChange: () => {} },
    interiors: { current: null, roomAt: () => null, define: () => {}, area: () => ({ x: 0, z: 0, w: 16, d: 16 }) },
  })
  g.services['economy:wallet'] = { bells, spend: (n: number) => bells.value >= n && ((bells.value -= n), true) }
  g.services['items:inventory'] = {
    count: (_a: Entity, id: string) => count(id),
    remove: (_a: Entity, id: string, n: number) => void pockets.set(id, count(id) - n),
  }
  g.load(house as never)
  for (const l of (JSON5.parse(levelData) as { entries: Array<{ id: string }> }).entries) g.registry('house:levels').register(l as never, 'test')
  const saver = savers[0]!
  saver.load({ ...(saver.save() as object), level, basement })
  const works = () => g.services['house:works'] as Services['house:works']
  const pay = (room: string) => {
    const cost = works()
      .rooms()
      .find((r) => r.id === room)!.cost
    bells.value = cost.bells
    for (const it of cost.items) pockets.set(it.item, it.count)
    return cost
  }
  g.spawn({ player: {}, transform: { x: 30, y: 4, z: 30, rotY: 0 } } as never)
  return {
    g,
    works,
    saver,
    bells,
    pockets,
    pay,
    room: (id: string) =>
      works()
        .rooms()
        .find((r) => r.id === id),
  }
}

describe('wings of the house', () => {
  it('a new house has one hall, and each side but the front may get a wing', () => {
    const { works } = home()
    expect(
      works()
        .rooms()
        .map((r) => r.id),
    ).toEqual([HOME])
    const hall = works().rooms()[0]!
    expect([hall.w, hall.d]).toEqual([8, 8])
    expect(hall.sides).toEqual([
      { side: 'left', may: 'ok' },
      { side: 'right', may: 'ok' },
      { side: 'back', may: 'ok' },
    ])
    expect(hall.cost.bells).toBeGreaterThan(0)
  })

  it('a wing is paid for in whistles and things, and the room is wider at once', () => {
    const { works, pay, bells, pockets, room, saver } = home()
    const cost = pay(HOME)
    expect(works().extend(HOME, 'left')).toBe('ok')
    expect(bells.value).toBe(0)
    for (const it of cost.items) expect(pockets.get(it.item)).toBe(0)
    expect([room(HOME)!.w, room(HOME)!.d]).toEqual([10, 8])
    expect((saver.save() as { wings: object }).wings).toEqual({ [HOME]: { left: 2, right: 0, back: 0 } })
    pay(HOME)
    expect(works().extend(HOME, 'back')).toBe('ok')
    expect([room(HOME)!.w, room(HOME)!.d]).toEqual([10, 10])
  })

  it('nothing is taken when the price is not all there, or the side has its wing', () => {
    const { works, pay, bells, room } = home()
    expect(works().extend(HOME, 'right')).toBe('poor')
    const cost = pay(HOME)
    bells.value -= 1
    expect(works().extend(HOME, 'right')).toBe('poor')
    expect(room(HOME)!.w).toBe(8)
    bells.value = cost.bells
    expect(works().extend(HOME, 'right')).toBe('ok')
    pay(HOME)
    expect(works().extend(HOME, 'right')).toBe('most')
    expect(bells.value).toBe(cost.bells)
    expect(works().extend('house:nowhere', 'left')).toBe('none')
  })

  it('a wing underground costs less than in the hall, and upstairs more', () => {
    const { room } = home(3, true)
    const [hall, attic, basement] = [room(HOME)!, room(ATTIC)!, room(BASEMENT)!]
    expect(basement.cost.bells).toBeLessThan(hall.cost.bells)
    expect(attic.cost.bells).toBeGreaterThan(hall.cost.bells)
  })

  it('the wings stay when the house grows', () => {
    const { works, pay, room, saver } = home(1)
    pay(HOME)
    works().extend(HOME, 'left')
    saver.load({ ...(saver.save() as object), level: 3 })
    expect([room(HOME)!.w, room(HOME)!.d]).toEqual([14, 12])
    expect(room(HOME)!.sides.find((s) => s.side === 'left')!.may).toBe('most')
  })
})
