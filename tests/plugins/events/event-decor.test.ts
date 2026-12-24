/** A festival's decorations belong to the island: the real events plugin over a fake island. */
import { expect, it } from 'vitest'
import events from '../../../src/plugins/events'
import type { Entity } from '../../../src/sdk'
import { fakeGame } from '../../helpers/fakeApi'

it('a festival’s decorations are not the player’s furnishing', () => {
  const g = fakeGame()
  Object.assign(g.api, { config: { define: (s: { parse(v: unknown): unknown }) => s.parse({}), onChange: () => {} } })
  g.load(events)
  const theirs = { decor: { piece: 'decor:lamp', variant: 'v' }, eventDecor: { event: 'events:fair' } } as Entity
  const mine = { decor: { piece: 'decor:lamp', variant: 'v' } } as Entity
  expect(g.hooks.run('decor:fixed', false, { entity: theirs })).toBe(true)
  expect(g.hooks.run('decor:fixed', false, { entity: mine })).toBe(false)
  expect(g.hooks.run('decor:canTake', true, { entity: theirs, actor: mine })).toBe(false)
})
