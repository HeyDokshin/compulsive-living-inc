/** What a neighbour may come into view with is known while the island loads: the picture does not stop for it. */
import { expect, it, vi } from 'vitest'
import { readyProps } from '../../../src/plugins/villagers/ready'

it('every kind of thing neighbours carry is named beforehand, once', () => {
  const expected = vi.fn()
  let loaded = (_: { id: string }) => {}
  const items = new Map([
    ['v:lantern', { model: 'v:lantern_model' }],
    ['v:book', { model: 'v:book_model' }],
  ])
  const api = {
    id: 'villagers',
    events: { on: (_: string, fn: typeof loaded) => void (loaded = fn) },
    registry: () => items,
    render: { views: { expect: expected } },
  } as unknown as Parameters<typeof readyProps>[0]
  const registry = (props: Array<string | undefined>) => ({ all: () => props.map((prop) => ({ prop })) })
  const worn = { outfits: registry(['v:lantern', undefined]), defs: registry(['v:book', 'v:lantern']) }
  readyProps(api, worn as unknown as Parameters<typeof readyProps>[1])
  loaded({ id: 'items' })
  expect(expected).not.toHaveBeenCalled()
  loaded({ id: 'villagers' })
  expect(expected.mock.calls[0]![0].map((m: { ref: string }) => m.ref).sort()).toEqual(['v:book_model', 'v:lantern_model'])
})
