/** The tools one comes with may be put down at any moment: the picture does not stop for the first of them. */
import { expect, it, vi } from 'vitest'
import { readyDrops } from '../../../src/plugins/items/ready'

it('what the pockets start with is named beforehand, once, and the parcel', () => {
  const expected = vi.fn()
  let loaded = (_: { id: string }) => {}
  const api = {
    id: 'items',
    events: { on: (_: string, fn: typeof loaded) => void (loaded = fn) },
    render: { views: { expect: expected } },
  } as unknown as Parameters<typeof readyDrops>[0]
  // (a mod's thing whose plugin is not there has no model)
  const models: Record<string, string> = { 'c:axe': 'c:axe', 'c:gold_axe': 'c:axe', 'c:chair': 'i:parcel' }
  readyDrops(api, [{ id: 'c:axe' }, { id: 'c:gold_axe' }, { id: 'c:chair' }, { id: 'm:gone' }], (id) => models[id], 'i:parcel')
  loaded({ id: 'core' })
  expect(expected).not.toHaveBeenCalled()
  loaded({ id: 'items' })
  expect(expected.mock.calls[0]![0].map((m: { ref: string }) => m.ref).sort()).toEqual(['c:axe', 'i:parcel'])
})
