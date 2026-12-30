/** On an islet one is offered to catch only what can live there. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { HeadlessGame } from '../../src/engine/headless/HeadlessGame'
import { action, clock, goInto, headlessIsland, playerOf, service } from '../helpers/headlessIsland'

vi.setConfig({ testTimeout: 60_000 })
beforeEach(() => clock(2026, 5, 20))
afterEach(() => void vi.useRealTimers())
const frame = (g: HeadlessGame) => {
  for (const s of g.scheduler.list()) if (s.phase === 'render') g.scheduler.setEnabled(s.id, s.id === 'expeditions:islet')
  g.scheduler.run('render', { dt: 1 / 60 } as never)
}

it.each(['caves', 'cape', 'spring', 'far_grove', 'far_reef'])('%s: fish and insects live there, and the net and the rod are offered', async (name) => {
  const g = await headlessIsland()
  const id = `expeditions:${name}`
  const all = service(g, 'collection:catalog')
    .all()
    .filter((s) => s.place.includes(id))
  expect(new Set(all.map((s) => s.kind))).toEqual(new Set(['fish', 'bug']))
  goInto(g, id)
  const a = g.interiors.area(id)
  for (const kind of ['fish', 'bug'] as const) {
    const def = action(g, `expeditions:${kind}`)
    let spots = 0
    for (let x = a.x; x < a.x + a.w; x++) for (let z = a.z; z < a.z + a.d; z++) if (def.when!({ actor: playerOf(g), x, z } as never)) spots++
    expect(spots > 0, kind).toBe(all.some((s) => s.kind === kind))
  }
})

it('spots nobody comes to now are not asked about every frame', async () => {
  const g = await headlessIsland()
  goInto(g, 'expeditions:caves')
  const pick = vi.spyOn(service(g, 'collection:catalog'), 'pick').mockReturnValue(undefined)
  for (let i = 0; i < 60; i++) frame(g)
  expect(pick.mock.calls.length).toBeLessThanOrEqual(12)
})
