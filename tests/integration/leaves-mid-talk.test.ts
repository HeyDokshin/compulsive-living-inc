/** A neighbour who moves away at midnight while one talks with them: the talk is over, no empty window stays. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { action, clock, headlessIsland, having, playerOf, service } from '../helpers/headlessIsland'

beforeEach(() => clock(2026, 5, 1))
afterEach(() => void vi.useRealTimers())

it('the talk ends with them', async () => {
  const g = await headlessIsland(5)
  const who = [...service(g, 'villagers:bond').ids()][0]!
  const npc = having(g, 'villager').find((e) => e.villager!.id === who)!
  service(g, 'villagers:office').askToLeave(who)
  action(g, 'villagers:talk').run!({ actor: playerOf(g), target: npc } as never)
  expect(g.ui.openId.value).toBe('villagers:talk')
  g.days(1, 5)
  expect(service(g, 'villagers:bond').get(who)).toBeNull()
  expect(having(g, 'villager')).not.toContain(npc)
  expect(g.ui.openId.value).not.toBe('villagers:talk')
}, 60_000)
