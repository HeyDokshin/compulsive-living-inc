import { describe, expect, it } from 'vitest'
import {
  addItems,
  countItems,
  createInventory,
  heldItem,
  layoutSlots,
  moveBetween,
  moveSlot,
  removeItems,
  stillHas,
  sortSlots,
  splitSlot,
  takeFromSlot,
} from '../../../src/plugins/items/inventory'

describe('inventory', () => {
  it('stacks, overflows and reports what did not fit', () => {
    const inv = createInventory(3)
    expect(addItems(inv, 'a', 12, 10)).toBe(0)
    expect(inv.slots.map((s) => s?.count)).toEqual([10, 2, undefined])
    expect(addItems(inv, 'a', 3, 10)).toBe(0)
    expect(inv.slots[1]!.count).toBe(5)
    expect(addItems(inv, 'b', 25, 10)).toBe(15)
    expect(countItems(inv, 'a')).toBe(15)
  })

  it('removes from the end and clears the hands when the held stack runs out', () => {
    const inv = createInventory(3)
    addItems(inv, 'a', 3, 10)
    addItems(inv, 'tool', 1, 1)
    inv.equipped = 1
    expect(heldItem(inv)).toBe('tool')
    expect(removeItems(inv, 'tool', 5)).toBe(1)
    expect(heldItem(inv)).toBe(null)
    expect(takeFromSlot(inv, 0, 2)).toEqual({ id: 'a', count: 2 })
    expect(inv.slots[0]!.count).toBe(1)
  })

  it('swaps or merges slots and keeps the equipped item in hand', () => {
    const inv = createInventory(3)
    addItems(inv, 'tool', 1, 1)
    addItems(inv, 'a', 4, 10)
    inv.equipped = 0
    moveSlot(inv, 0, 2, () => 10)
    expect(inv.slots[2]!.id).toBe('tool')
    expect(inv.equipped).toBe(2)
    inv.slots[0] = { id: 'a', count: 8 }
    moveSlot(inv, 1, 0, () => 10) // merge 4 into 8 → 10 + 2 left
    expect(inv.slots[0]!.count).toBe(10)
    expect(inv.slots[1]!.count).toBe(2)
  })

  it('puts tools on the quick bar and the rest in the pockets, each overflowing into the other', () => {
    const inv = createInventory(2, 2)
    expect(inv.slots).toHaveLength(4)
    addItems(inv, 'apple', 1, 10)
    addItems(inv, 'axe', 1, 1, undefined, true)
    expect(inv.slots.map((s) => s?.id)).toEqual(['axe', undefined, 'apple', undefined])
    addItems(inv, 'rod', 1, 1, undefined, true)
    addItems(inv, 'net', 1, 1, undefined, true) // the bar is full: into the pockets
    expect(inv.slots.map((s) => s?.id)).toEqual(['axe', 'rod', 'apple', 'net'])
    expect(addItems(inv, 'shell', 1, 10)).toBe(1)
    inv.slots[0] = null
    expect(addItems(inv, 'shell', 1, 10)).toBe(0) // the pockets are full: onto the bar
    expect(inv.slots[0]!.id).toBe('shell')
  })

  it('moves the held thing with its stack between the bar and the pockets', () => {
    const inv = createInventory(2, 2)
    addItems(inv, 'axe', 1, 1, undefined, true)
    addItems(inv, 'apple', 3, 10)
    inv.equipped = 0
    expect(moveSlot(inv, 0, 2, () => 10)).toBe(true) // swaps with the apples
    expect(inv.slots.map((s) => s?.id)).toEqual(['apple', undefined, 'axe', undefined])
    expect(inv.equipped).toBe(2)
    expect(moveSlot(inv, 2, 2, () => 10)).toBe(false)
    expect(moveSlot(inv, 1, 3, () => 10)).toBe(false) // nothing there to move
  })

  it('exchanges with a chest: what leaves the pockets leaves the hands', () => {
    const inv = createInventory(2)
    addItems(inv, 'axe', 1, 1)
    inv.equipped = 0
    const chest = [null, { id: 'apple', count: 2 }]
    expect(moveBetween(inv, 0, chest, 1, () => 10)).toBe(true)
    expect(inv.slots[0]).toEqual({ id: 'apple', count: 2 })
    expect(chest[1]).toEqual({ id: 'axe', count: 1 })
    expect(inv.equipped).toBe(null)
    expect(moveBetween(inv, 1, chest, 1, () => 10, true)).toBe(true) // back, into another slot
    expect(inv.slots[1]).toEqual({ id: 'axe', count: 1 })
    expect(chest[1]).toBe(null)
  })

  it('lays old pockets out with a quick bar: tools first, the held thing still held, nothing lost', () => {
    const inv = createInventory(4)
    for (const id of ['apple', 'axe', 'shell', 'rod']) addItems(inv, id, 1, 10)
    inv.equipped = 3
    const tool = (id: string) => id === 'axe' || id === 'rod'
    expect(layoutSlots(inv, 2, 3, tool)).toEqual([])
    expect(inv.hotbar).toBe(2)
    expect(inv.slots.map((s) => s?.id)).toEqual(['axe', 'rod', 'apple', 'shell', undefined])
    expect(heldItem(inv)).toBe('rod')
    // laid out already: nothing moves, however it was rearranged since
    moveSlot(inv, 0, 4, () => 10)
    expect(layoutSlots(inv, 2, 3, tool)).toEqual([])
    expect(inv.slots.map((s) => s?.id)).toEqual([undefined, 'rod', 'apple', 'shell', 'axe'])
    // smaller pockets: the bar keeps its places, what has no slot comes back
    expect(layoutSlots(inv, 1, 1, tool).map((s) => s.id)).toEqual(['shell', 'axe'])
    expect(inv.slots.map((s) => s?.id)).toEqual(['rod', 'apple'])
    expect(heldItem(inv)).toBe('rod')
  })

  it('tells what was put away from what is gone: only the first is taken behind the back', () => {
    const inv = createInventory(3)
    addItems(inv, 'apple', 1, 10)
    addItems(inv, 'axe', 1, 1)
    expect(stillHas(inv, 0, 'apple')).toBe(true)
    // (dropped, eaten: it is on the ground already, not in the hand as well)
    takeFromSlot(inv, 0, 1)
    expect(stillHas(inv, 0, 'apple')).toBe(false)
    // another put into its place (exchanged)
    expect(stillHas(inv, 1, 'apple')).toBe(false)
    // empty hands go for a thing as they are
    expect(stillHas(inv, null, null)).toBe(true)
  })

  it('splits a stack onto an empty slot or one with the same thing, and never loses a piece', () => {
    const inv = createInventory(5)
    inv.hotbar = 1
    inv.slots[2] = { id: 'apple', count: 9 }
    // without a place: the first empty pocket, not the quick bar
    expect(splitSlot(inv, 2, 4, () => 10)).toBe(true)
    expect(inv.slots.map((s) => s?.count)).toEqual([undefined, 4, 5, undefined, undefined])
    expect(splitSlot(inv, 2, 2, () => 5, 1)).toBe(true) // (tops up as far as a stack goes)
    expect(inv.slots.map((s) => s?.count)).toEqual([undefined, 5, 4, undefined, undefined])
    expect(splitSlot(inv, 2, 2, () => 5, 1)).toBe(false) // no room there
    inv.slots[3] = { id: 'axe', count: 1 }
    expect(splitSlot(inv, 2, 2, () => 5, 3)).toBe(false) // another thing
    expect(splitSlot(inv, 2, 4, () => 5)).toBe(false) // all of it is no part
    expect(splitSlot(inv, 3, 1, () => 5)).toBe(false)
    expect(countItems(inv, 'apple')).toBe(9)
    // painted otherwise is another thing
    inv.slots[4] = { id: 'apple', count: 1, finish: { dye: '#ff0000' } as never }
    expect(splitSlot(inv, 2, 1, () => 10, 4)).toBe(false)
  })

  it('puts the pockets in order: stacks together, things by their kind, the quick bar and the hands as they were', () => {
    const inv = createInventory(8)
    inv.hotbar = 2
    inv.slots.splice(
      0,
      8,
      { id: 'rod', count: 1 },
      null,
      { id: 'shell', count: 2 },
      null,
      { id: 'apple', count: 6 },
      { id: 'axe', count: 1 },
      { id: 'apple', count: 7 },
      null,
    )
    inv.equipped = 6 // the second stack of apples
    const rank = (id: string) => ['axe', 'apple'].indexOf(id) >>> 0 // (the unknown last)
    sortSlots(
      inv,
      rank,
      (id) => id,
      () => 10,
    )
    expect(inv.slots.map((s) => s && [s.id, s.count])).toEqual([['rod', 1], null, ['axe', 1], ['apple', 10], ['apple', 3], ['shell', 2], null, null])
    expect(inv.equipped).toBe(3)
    expect(heldItem(inv)).toBe('apple')
    inv.equipped = 0 // on the bar: stays there
    sortSlots(
      inv,
      rank,
      (id) => id,
      () => 10,
    )
    expect(heldItem(inv)).toBe('rod')
  })
})
