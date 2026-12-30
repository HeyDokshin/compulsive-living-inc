/** The house grows round its furniture: a bed carried into the new corner never ends up in the stairs or across the way to them. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { clock, goInto, headlessIsland, having, service } from '../helpers/headlessIsland'
import type { HeadlessGame } from '../../src/engine/headless/HeadlessGame'
beforeEach(() => clock(2026, 5, 1))
afterEach(() => void vi.useRealTimers())
/** What stands in the room, by the cells it takes. */
const standing = (g: HeadlessGame, room = 'house:home') => {
  const a = g.interiors.area(room)
  const d = service(g, 'decor:pieces')
  return having(g, 'decor')
    .filter((e) => g.interiors.roomAt(e.transform!.x, e.transform!.z) === room)
    .map((e) => {
      const r = d.rect(e)
      return { p: e.decor!.piece, x0: r.x0 - a.x, z0: r.z0 - a.z, x1: r.x1 - a.x, z1: r.z1 - a.z }
    })
}
const onStairs = (g: HeadlessGame, room = 'house:home') => {
  const a = g.interiors.area(room)
  return standing(g, room).filter((f) => {
    if (f.p.includes('rug')) return false
    for (let x = Math.floor(f.x0 + 0.01); x < f.x1 - 0.01; x++)
      for (let z = Math.floor(f.z0 + 0.01); z < f.z1 - 0.01; z++)
        if (g.world.getBlock(a.x + x, 9, a.z + z) !== 'air' || g.hooks.run('place:blocked', false, { x: a.x + x, y: 9, z: a.z + z })) return true
    return false
  })
}
const house = (g: HeadlessGame, ...a: string[]) =>
  g.commands
    .all()
    .find((c) => c.name === 'house')!
    .run(a, {} as never)
const grow = (g: HeadlessGame) => {
  service(g, 'house:works').order()
  house(g, 'paid')
  clockDay++
  vi.setSystemTime(new Date(2026, 5, clockDay, 12))
  g.tick(5)
}
let clockDay = 1
it('starting furniture never ends up in the stairs as the house grows by the office', async () => {
  clockDay = 1
  const g = await headlessIsland(5)
  goInto(g, 'house:home')
  onStairs(g)
  const out: string[] = []
  for (let l = 1; l <= 3; l++) {
    goInto(g, null)
    grow(g)
    expect(service(g, 'house:info').level()).toBe(l)
    goInto(g, 'house:home')
    out.push(...onStairs(g).map((f) => `level ${l}: ${JSON.stringify(f)}`))
    if (l === 2) {
      service(g, 'house:works').dig()
      house(g, 'paid')
      goInto(g, null)
      clockDay++
      vi.setSystemTime(new Date(2026, 5, clockDay, 12))
      g.tick(5)
      goInto(g, 'house:home')
      out.push(...onStairs(g).map((f) => `level 2+b: ${JSON.stringify(f)}`))
    }
  }
  expect(out).toEqual([])
}, 60000)
it('without a basement', async () => {
  clockDay = 1
  const g = await headlessIsland(5)
  goInto(g, 'house:home')
  for (let l = 1; l <= 3; l++) {
    goInto(g, null)
    grow(g)
    goInto(g, 'house:home')
  }
  expect(onStairs(g)).toEqual([])
}, 60000)
