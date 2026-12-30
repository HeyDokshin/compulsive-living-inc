/** A building is built where it was pegged out, whoever stands on the plot and whatever lies about. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { clock, headlessIsland, playerOf, savedOf, service } from '../helpers/headlessIsland'
import type { HeadlessGame } from '../../src/engine/headless/HeadlessGame'
beforeEach(() => clock(2026, 5, 1))
afterEach(() => void vi.useRealTimers())
const ID = 'projects:greenhouse'
const run = (g: HeadlessGame, ...a: string[]) =>
  g.commands
    .all()
    .find((c) => c.name === 'projects')!
    .run(a, {} as never)
const site = (g: HeadlessGame) =>
  savedOf<{ projects: Record<string, { shown: number; site?: { built: boolean; cells: { x: number; z: number }[] } }> }>(g, 'projects').projects[ID]!
const show = (g: HeadlessGame, n: number) => {
  for (let i = 0; i < 40 && site(g).shown < n; i++) g.tick(0.6)
  expect(site(g).shown).toBe(n)
}
const corner = (g: HeadlessGame) => {
  const c = site(g).site!.cells[0]!
  return { x: c.x, z: c.z }
}
const until = async (drop: (g: HeadlessGame) => void) => {
  const g = await headlessIsland(5)
  run(g, 'fill', 'greenhouse')
  show(g, 1)
  const pegged = corner(g)
  drop(g)
  run(g, 'fill', 'greenhouse')
  show(g, 2)
  run(g, 'fill', 'greenhouse')
  show(g, 3)
  expect(site(g).site!.built).toBe(true)
  return { pegged, built: corner(g) }
}
it('control: built where it was pegged out', async () => {
  const { pegged, built } = await until(() => {})
  expect(built).toEqual(pegged)
}, 60000)
it('a stick lying beside the pegs', async () => {
  const { pegged, built } = await until((g) => {
    const c = corner(g)
    service(g, 'items:inventory').spawnDrop('core:stick', 1, c.x - 0.5, playerOf(g).transform!.y, c.z + 2.5)
    g.tick(0.1)
  })
  expect(built).toEqual(pegged)
}, 60000)
it('the player standing on the pegged plot', async () => {
  const { pegged, built } = await until((g) => {
    const c = corner(g)
    Object.assign(playerOf(g).transform!, { x: c.x + 3.5, z: c.z + 2.5, y: g.world.surfaceY(c.x + 3, c.z + 2) })
  })
  expect(built).toEqual(pegged)
}, 60000)
