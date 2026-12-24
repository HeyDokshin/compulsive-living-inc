/** A finish put on one thing of a stack: the one is split off, stays in the hand, and is paid for or not at all. */
import { expect, it, vi } from 'vitest'
import type { Finish } from '../../../src/sdk'
import { createInventory, addItems, refinish, moveSlot, takeFromSlot } from '../../../src/plugins/items/inventory'
import { putInto, type Slot } from '../../../src/plugins/storage/slots'

const finish: Finish = { quality: 'patterned', pattern: 'stars', color: '#6789ab' }

it('splits one legacy item, keeps it equipped, separates different finishes and rejects failed payments atomically', () => {
  const inv = createInventory(2)
  addItems(inv, 'a', 4, 10)
  inv.equipped = 0
  const no = vi.fn(() => false)
  const yes = vi.fn(() => true)
  expect(refinish(inv, 0, finish, no)).toBe('funds')
  expect(inv.slots[0]).toEqual({ id: 'a', count: 4 })
  expect(refinish(inv, 0, finish, yes)).toBe('done')
  expect(inv.slots[0]).toEqual({ id: 'a', count: 1, finish })
  expect(refinish(inv, 1, finish, yes)).toBe('full')
  const store = vi.fn()
  expect(refinish(inv, 1, finish, no, store)).toBe('funds')
  expect(store).not.toHaveBeenCalled()
  expect(inv.slots[1]).toEqual({ id: 'a', count: 3 })
  expect(refinish(inv, 0, finish, yes)).toBe('unchanged')
  expect(yes).toHaveBeenCalledTimes(1)
  moveSlot(inv, 0, 1, () => 10)
  expect(inv.equipped).toBe(1)
  const unit = takeFromSlot(inv, 1, 1)!
  const slots: Slot[] = [{ id: 'a', count: 1 }, null]
  expect(putInto(slots, unit.id, 1, 10, unit.finish)).toBe(0)
  expect(slots[1]).toEqual({ id: 'a', count: 1, finish })
  expect(putInto(slots, 'a', 1, 10, { ...finish, pattern: 'waves' })).toBe(1)
})
