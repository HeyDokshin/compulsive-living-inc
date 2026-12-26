/** What stands on a new island goes into the save: each of its parts is told of (`api.components.define`), with a schema to read it back by. */
import { expect, it, vi } from 'vitest'
import { wholeIsland } from '../helpers/wholeIsland'

it('every part of what a new island is made with is defined', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  // (seeds with logs, stumps and driftwood among them)
  for (const seed of [5, 7, 777]) await wholeIsland(seed)
  const unknown = warn.mock.calls.map((c) => String(c[0])).filter((m) => m.includes('api.components.define'))
  expect([...new Set(unknown)]).toEqual([])
}, 60_000)
