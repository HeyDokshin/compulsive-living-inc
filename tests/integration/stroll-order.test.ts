/** A neighbour with a place of their own (`stories`) is on the trail when `projects` sent them there, whichever plugin was loaded first. */
import { afterEach, expect, it, vi } from 'vitest'
import { clock, headlessIsland, playerOf, reloadWith, savedOf } from '../helpers/headlessIsland'
afterEach(() => void vi.useRealTimers())

interface Cell {
  x: number
  z: number
}
interface Arc {
  id: string
  villager: string
  place: { hours: [number, number] }
}
const HOUR = 19.5

it('a neighbour whose story place is closed for the evening strolls on the trail they were sent to', async () => {
  clock(2026, 5, 1, HOUR)
  const g = await headlessIsland()
  const projects = () => savedOf<{ projects: Record<string, { route: Cell[] }> }>(g, 'projects').projects
  const trail = 'projects:shore_trail'
  await reloadWith(g, 'projects', { projects: { ...projects(), [trail]: { ...projects()[trail]!, started: true, stage: 4, shown: 4 } } })
  const route = projects()[trail]!.route
  const run = (name: string, v: unknown, ctx: object) => g.hooks.run(name as never, v as never, ctx as never) as unknown
  const onTrail = (id: string) => {
    const at = run('villagers:spot', null, { id }) as Cell | null
    return !!at && route.some((c) => c.x === Math.floor(at.x) && c.z === Math.floor(at.z))
  }
  const arcs = g.registries.get('stories:arcs' as never).all() as unknown as Arc[]
  const arcOf = (id: string) => arcs.find((a) => a.villager === id && a.place.hours[0] < a.place.hours[1] && a.place.hours[1] <= HOUR)
  const strollers = () =>
    Object.keys(savedOf<{ residents: object }>(g, 'villagers').residents).filter(
      (id) => arcOf(id) && run('villagers:activity', 'wander', { id, hour: HOUR }) === 'own',
    )
  for (let d = 0; d < 12 && !strollers().length; d++) g.days(1, 5)
  const id = strollers()[0]!
  expect(id).toBeDefined()
  expect(onTrail(id), 'control: with no story place').toBe(true)
  const arc = arcOf(id)!
  const s = savedOf<{ arcs: Record<string, object>; spots: object }>(g, 'stories')
  const home = playerOf(g).transform!
  await reloadWith(g, 'stories', { spots: { ...s.spots, [arc.id]: { x: Math.floor(home.x), y: home.y, z: Math.floor(home.z) } } })
  expect(run('villagers:activity', 'wander', { id, hour: HOUR })).toBe('own')
  expect(onTrail(id), 'with a story place, out of its hours').toBe(true)
}, 60_000)
