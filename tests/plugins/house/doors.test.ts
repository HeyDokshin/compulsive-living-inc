import { describe, expect, it } from 'vitest'
import { doorOn, facingIn, opposite, stepIn } from '../../../src/plugins/house/doors'
import { approach, basementWell, lampsOf, onCell, planRoom, stairsUp, windowsOf } from '../../../src/plugins/house/room'
import { extendRoom } from '../../../src/plugins/house/wings'

describe('doors between the rooms of the house', () => {
  it('are in the wall of their side, near its far end, never in a corner', () => {
    const p = planRoom(8, 8) // x0 = z0 = 4
    expect(doorOn(p, 'left')).toEqual({ x: 4, z: 10 })
    expect(doorOn(p, 'right')).toEqual({ x: 11, z: 10 })
    expect(doorOn(p, 'back')).toEqual({ x: 10, z: 4 })
    expect(doorOn(p, 'front')).toEqual({ x: 10, z: 11 })
    for (const wall of ['left', 'right', 'back', 'front'] as const) expect(p.kindAt(doorOn(p, wall).x, doorOn(p, wall).z)).toBe('wall')
  })

  it('one steps in beside them, facing into the room', () => {
    const p = planRoom(8, 8)
    expect(stepIn(p, 'left')).toEqual({ x: 5, z: 10 })
    expect(stepIn(p, 'right')).toEqual({ x: 10, z: 10 })
    expect(stepIn(p, 'back')).toEqual({ x: 10, z: 5 })
    expect(stepIn(p, 'front')).toEqual({ x: 10, z: 10 })
    expect(Math.sin(facingIn('left'))).toBeCloseTo(1) // from the left wall: towards +x
    expect(Math.sin(facingIn('right'))).toBeCloseTo(-1)
    expect(Math.cos(facingIn('back'))).toBeCloseTo(1) // from the back wall: towards +z
    expect(Math.cos(facingIn('front'))).toBeCloseTo(-1)
  })

  it('a room is entered through the wall facing the one left by', () => {
    expect(opposite('left')).toBe('right')
    expect(opposite('right')).toBe('left')
    expect(opposite('back')).toBe('front')
  })

  it('keep clear of the stairs and of the windows left in the walls, in a big house with wings too', () => {
    for (const p of [planRoom(12, 12), extendRoom(planRoom(12, 12), { left: 2, right: 2, back: 2 }), planRoom(10, 10)]) {
      const up = stairsUp(p, 4, 4)
      const down = basementWell(p, 0.75, 4)
      const taken = [...up.cells, up.landing!, ...down.cells, ...approach(up), ...approach(down)]
      const doors = (['left', 'right', 'back'] as const).map((side) => doorOn(p, side))
      for (const side of ['left', 'right', 'back'] as const) {
        const at = stepIn(p, side)
        expect(taken.some((c) => c.x === at.x && c.z === at.z)).toBe(false)
      }
      const panes = windowsOf(p, doors)
      for (const d of doors) expect(panes.some((c) => c.x === d.x && c.z === d.z)).toBe(false)
    }
  })
})

describe('the lamps of a room without windows', () => {
  it('hang on the walls of the room: seven of them, no two on one cell', () => {
    const p = planRoom(8, 8)
    const lamps = lampsOf(p)
    expect(lamps).toHaveLength(7)
    expect(new Set(lamps.map((c) => `${c.x},${c.z}`)).size).toBe(7)
    for (const c of lamps) expect(c.x === p.x0 || c.x === p.x0 + p.w - 1 || c.z === p.z0 || c.z === p.z0 + p.d - 1).toBe(true)
  })

  it('a cell is told from another, and from none', () => {
    expect(onCell({ x: 2, z: 3 }, 2, 3)).toBe(true)
    expect(onCell({ x: 2, z: 3 }, 3, 2)).toBe(false)
    expect(onCell(null, 2, 3)).toBe(false)
  })
})
