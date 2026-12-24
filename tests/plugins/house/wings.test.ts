import { describe, expect, it } from 'vitest'
import { planRoom } from '../../../src/plugins/house/room'
import { extendRoom, mayExtend, noWings, wingCost, type Wings } from '../../../src/plugins/house/wings'
import { payable } from '../../../src/shared/cost'

const wings = (w: Partial<Wings>): Wings => ({ ...noWings(), ...w })

describe('wings of a room', () => {
  it('none leave the room as it was', () => {
    const base = planRoom(8, 8)
    const p = extendRoom(base, noWings())
    expect([p.x0, p.z0, p.w, p.d]).toEqual([base.x0, base.z0, 8, 8])
    expect(p.door).toEqual(base.door)
  })

  it('one on the left adds cells there: the door and the right wall stay where they were', () => {
    const base = planRoom(8, 8)
    const p = extendRoom(base, wings({ left: 2 }))
    expect([p.x0, p.z0, p.w, p.d]).toEqual([2, 4, 10, 8])
    expect(p.door).toEqual(base.door)
    expect(p.spawn).toEqual(base.spawn)
    expect(p.kindAt(2, 6)).toBe('wall')
    expect(p.kindAt(4, 6)).toBe('floor') // the old left wall is floor now
    expect(p.kindAt(11, 6)).toBe('wall')
    expect(p.kindAt(base.door.x, base.door.z)).toBe('door')
    expect(p.outward(2, 6)).toEqual({ x: -1, z: 0 })
  })

  it('one at the back and one on the right add up', () => {
    const p = extendRoom(planRoom(8, 8), wings({ back: 2, right: 2 }))
    expect([p.x0, p.z0, p.w, p.d]).toEqual([4, 2, 10, 10])
    expect(p.kindAt(13, 5)).toBe('wall')
    expect(p.kindAt(8, 2)).toBe('wall')
    expect(p.outward(8, 2)).toEqual({ x: 0, z: -1 })
  })

  it('may be built while the room stays inside its area and the side is not at its most', () => {
    const p = planRoom(12, 12) // x0 = 2 in a 16-cell area
    const rule = { cells: 2, most: 2 }
    expect(mayExtend(p, noWings(), 'left', rule, 16, 16)).toBe('ok')
    expect(mayExtend(p, wings({ left: 2 }), 'left', rule, 16, 16)).toBe('most')
    expect(mayExtend(planRoom(12, 12, 14, 14), noWings(), 'right', rule, 14, 14)).toBe('tight')
    expect(mayExtend(planRoom(8, 8), wings({ back: 2 }), 'back', { cells: 2, most: 4 }, 16, 16)).toBe('ok')
  })

  it('costs less underground and more upstairs', () => {
    const base = { bells: 10000, items: [{ item: 'core:wood', count: 10 }] }
    expect(wingCost(base, 1)).toEqual(base)
    expect(wingCost(base, 0.75)).toEqual({ bells: 7500, items: [{ item: 'core:wood', count: 8 }] })
    expect(wingCost(base, 1.5)).toEqual({ bells: 15000, items: [{ item: 'core:wood', count: 15 }] })
    expect(payable(wingCost(base, 0.75), 7500, () => 8)).toBe('ok')
  })
})
