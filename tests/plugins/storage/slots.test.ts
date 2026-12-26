/** Tidying a chest: nothing is lost, like things lie together, paint keeps things apart. */
import { expect, it } from 'vitest'
import { sortSlots, type Slot } from '../../../src/plugins/storage/slots'

it('puts like things in one stack, kinds in their order, and the empty cells last', () => {
  const finish = { quality: 'normal', color: '#aa3322' } as const
  const slots: Slot[] = [{ id: 'b', count: 4 }, null, { id: 'a', count: 1 }, { id: 'b', count: 9 }, { id: 'a', count: 1, finish }, null]
  sortSlots(
    slots,
    () => 10,
    (id) => (id === 'a' ? 0 : 1),
  )
  expect(slots).toEqual([{ id: 'a', count: 1 }, { id: 'a', count: 1, finish }, { id: 'b', count: 10 }, { id: 'b', count: 3 }, null, null])
})
