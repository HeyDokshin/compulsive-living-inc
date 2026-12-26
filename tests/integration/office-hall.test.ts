/** The island office gone into on a real island: through its door and back, saved inside, growing with its level. */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { HeadlessGame } from '../../src/engine/headless/HeadlessGame'
import type { InteractionContext } from '../../src/engine/interact/Interactions'
import { HALL } from '../../src/plugins/administration/hall'
import { HALL_D, HALL_W, planHall } from '../../src/plugins/administration/layout'
import { action, clock, goInto, having, headlessIsland, playerOf, reload, service } from '../helpers/headlessIsland'

let g: HeadlessGame
beforeAll(async () => {
  clock(2026, 6, 15)
  g = await headlessIsland()
}, 60_000)
afterEach(() => {
  g.ui.close()
  level(1)
  if (g.interiors.current) goInto(g, null)
})
afterAll(() => void vi.useRealTimers())

const plan = (level = 1) => {
  const a = g.interiors.area(HALL)
  return planHall(a.x + Math.floor((a.w - HALL_W) / 2), a.z + Math.floor((a.d - HALL_D) / 2), level)
}
const ctx = (x: number, z: number) => ({ actor: playerOf(g), x, z, y: 9, entities: [], held: null }) as unknown as InteractionContext
const fixture = (c: { x: number; z: number }) => g.world.getBlock(c.x, 9, c.z)

const level = (n: number) => {
  const { state } = service(g, 'administration:desk')
  state.value = { ...state.value, level: n }
}

describe('the office hall', () => {
  it('is entered by the building’s door, and left where one came in', () => {
    const office = having(g, 'office')[0]!
    const at = office.transform!
    const c = { ...ctx(Math.floor(at.x), Math.floor(at.z)), entities: [office] }
    const enter = action(g, 'administration:enter')
    expect(enter.when!(c)).toBe(true)
    const change = vi.spyOn(g.transit, 'change').mockImplementation(() => Promise.resolve())
    enter.run(c)
    expect(change.mock.calls[0]![1]).toBe(HALL)
    change.mockRestore()
  })

  it('has the desk, the shelves and the island to use, and nothing of them outside', () => {
    const p = plan()
    const [talk, browse, model] = ['administration:talk', 'administration:browse', 'administration:model'].map((id) => action(g, id))
    expect(talk!.when!(ctx(p.desk[0]!.x, p.desk[0]!.z))).toBe(false)
    goInto(g, HALL)
    expect(fixture(p.desk[0]!)).toBe('administration:fixture')
    expect(talk!.when!(ctx(p.desk[0]!.x, p.desk[0]!.z))).toBe(true)
    // (the catalogues come with the third level)
    expect(browse!.when!(ctx(p.shelves[0]!.x, p.shelves[0]!.z))).toBe(false)
    level(3)
    expect(browse!.when!(ctx(p.shelves[0]!.x, p.shelves[0]!.z))).toBe(true)
    expect(model!.when!(ctx(p.table[0]!.x, p.table[0]!.z))).toBe(true)
    talk!.run(ctx(p.desk[0]!.x, p.desk[0]!.z))
    expect(g.ui.openWindow?.id).toBe('administration:office')
    g.ui.close()
    model!.run(ctx(p.table[0]!.x, p.table[0]!.z))
    expect(g.ui.openWindow?.id).toBe('minimap:full')
  })

  it('knows the land of the island from inside, for the map and the model', () => {
    service(g, 'minimap:island').land() // (as the door does)
    goInto(g, HALL)
    const land = service(g, 'minimap:island').land()!
    expect(land.land.w).toBeGreaterThan(20)
    const office = having(g, 'office')[0]!.transform!
    const cell = Math.floor(office.x) - land.x + (Math.floor(office.z) - land.z) * land.w
    expect(land.height[cell]).toBeGreaterThan(0)
  })

  it('a game saved inside opens inside, the room whole and the player on free floor', async () => {
    goInto(g, HALL)
    const p = plan()
    // (saved by a version where nothing stood there)
    Object.assign(playerOf(g).transform!, { x: p.table[0]!.x + 0.5, z: p.table[0]!.z + 0.5 })
    await reload(g)
    expect(g.interiors.current).toBe(HALL)
    expect(fixture(p.desk[0]!)).toBe('administration:fixture')
    const at = playerOf(g).transform!
    expect([at.x, at.z]).toEqual([p.entry.x, p.entry.z])
    expect(having(g, 'visitor').length).toBeLessThanOrEqual(1)
  }, 20_000)

  it('grows as the office does, with one in it', () => {
    goInto(g, HALL)
    const flag = { x: plan().x0 + 4, z: plan().z0 + 1 }
    expect(fixture(flag)).toBe('air')
    Object.assign(playerOf(g).transform!, { x: flag.x + 0.5, y: 9, z: flag.z + 0.5 })
    level(2)
    g.tick()
    expect(fixture(flag)).toBe('administration:fixture')
    expect(Math.floor(playerOf(g).transform!.z)).toBe(Math.floor(plan().entry.z))
  })
})
