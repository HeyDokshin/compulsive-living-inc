import { describe, expect, it } from 'vitest'
import { hatchOf, moveToWall, payment, planRoom, stairsOf, windowsOf } from '../src/plugins/house/room'
import { fits, topmost, type Placed } from '../src/plugins/decor/layers'

describe('house room', () => {
  it('centers the room and puts the door in the front wall', () => {
    const r = planRoom(8, 8)
    expect([r.x0, r.z0]).toEqual([4, 4])
    expect(r.door).toEqual({ x: 8, z: 11 })
    expect(r.kindAt(8, 11)).toBe('door')
    expect(r.kindAt(4, 6)).toBe('wall')
    expect(r.kindAt(6, 6)).toBe('floor')
    expect(r.kindAt(2, 2)).toBe('outside')
    expect(r.spawn).toEqual({ x: 8.5, z: 10.5 })
  })
  it('bigger rooms contain smaller ones (furniture stays inside after upgrades)', () => {
    const a = planRoom(8, 8)
    const b = planRoom(12, 12)
    const floor: string[] = []
    for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) if (a.kindAt(x, z) === 'floor') floor.push(b.kindAt(x, z))
    expect(floor).toHaveLength(36)
    expect(new Set(floor)).toEqual(new Set(['floor']))
  })
  it('puts windows in the back and side walls, never by the door or in a corner', () => {
    for (const size of [8, 10, 12]) {
      const r = planRoom(size, size)
      const w = windowsOf(r)
      expect(w).toHaveLength(4)
      for (const c of w) {
        expect(r.kindAt(c.x, c.z)).toBe('wall')
        expect(c.z).not.toBe(r.door.z)
        const corner = (c.x === r.x0 || c.x === r.x0 + r.w - 1) && (c.z === r.z0 || c.z === r.z0 + r.d - 1)
        expect(corner).toBe(false)
      }
    }
    expect(windowsOf(planRoom(5, 5))).toHaveLength(3)
  })
  it('pays the loan within what is owed and held', () => {
    expect(payment(10000, 3000, 50000)).toBe(3000)
    expect(payment(10000, 30000, 4000)).toBe(4000)
    expect(payment(-5, 100, 100)).toBe(0)
  })
})

describe('decor layers', () => {
  const p = (layer: Placed['layer'], surface = 0, y = 0): Placed<string> => ({ layer, surface, y, ref: layer })
  it('stacks rugs, furniture, tabletop things and wall pieces', () => {
    expect(fits('floor', [p('rug')]).ok).toBe(true)
    expect(fits('floor', [p('floor')]).ok).toBe(false)
    expect(fits('rug', [p('floor')]).ok).toBe(true)
    expect(fits('rug', [p('rug')]).ok).toBe(false)
    expect(fits('top', [p('floor')]).ok).toBe(false) // a chair has no top
    const table = fits('top', [p('rug'), p('floor', 0.69, 9)])
    expect(table.ok).toBe(true)
    expect(table.on?.surface).toBe(0.69)
    expect(fits('top', [p('floor', 0.69), p('top')]).ok).toBe(false)
    expect(fits('wall', []).ok).toBe(true)
  })
  it('reaches the topmost piece first', () => {
    expect(topmost([p('rug'), p('floor', 0.69), p('top')])?.ref).toBe('top')
    expect(topmost([p('rug'), p('floor')])?.ref).toBe('floor')
  })
})

describe('terraforming', async () => {
  const { terraformOp } = await import('../src/plugins/landscaping/terraform')
  const lim = { maxUp: 2, maxDown: 1, maxHeight: 20, minHeight: 8 }
  it('raises what is level with you and lowers what stands above', () => {
    expect(terraformOp(12, 12, 12, lim)).toBe('raise')
    expect(terraformOp(13, 12, 12, lim)).toBe('lower')
  })
  it('takes and puts a whole land level at once', async () => {
    const { terraformStep } = await import('../src/plugins/landscaping/terraform')
    expect(terraformStep(8, 8, 2)).toBe(2)
    expect(terraformStep(10, 8, 2)).toBe(2)
    expect(terraformStep(9, 8, 2)).toBe(1) // an odd block on the way
    expect(terraformOp(10, 8, 10, { ...lim, minHeight: 7 }, 2)).toBe('lower') // a natural ledge
    expect(terraformOp(8, 8, 8, { ...lim, minHeight: 7 }, 2)).toBe('raise')
    expect(terraformOp(10, 10, 8, { ...lim, minHeight: 7 }, 2)).toBeNull() // two levels: too high
  })
  it('keeps within the limits', () => {
    expect(terraformOp(14, 14, 12, lim)).toBeNull() // already +2
    expect(terraformOp(12, 11, 12, lim)).toBe('lower') // back down to the original is fine
    expect(terraformOp(11, 10, 12, lim)).toBeNull() // −1 already
    expect(terraformOp(9, 8, 9, lim)).toBeNull() // the sea level stays
  })
  it('builds at most 4 blocks above the ground: the 5th level only holds things put on top', () => {
    // ground 8 (level 1), top level 12 (level 5)
    const world = { maxUp: 4, maxDown: 1, maxHeight: 12, minHeight: 7 }
    expect(terraformOp(8, 8, 8, world)).toBe('raise') // 1st block
    expect(terraformOp(11, 11, 8, world)).toBe('raise') // 4th block: one now stands on level 5
    expect(terraformOp(12, 12, 8, world)).toBeNull() // a 5th block: no
    expect(terraformOp(9, 8, 9, world)).toBe('lower') // raised land back to the ground
    expect(terraformOp(8, 7, 8, world)).toBeNull() // never below the ground level
  })
})

describe('a bigger room', () => {
  it('takes pictures out with the walls', () => {
    const a = planRoom(8, 8)
    const b = planRoom(10, 10)
    expect(moveToWall(a, b, 4, 6)).toEqual({ x: 3, z: 6 }) // left wall
    expect(moveToWall(a, b, 7, 4)).toEqual({ x: 7, z: 3 }) // back wall
    expect(moveToWall(a, b, 11, 9)).toEqual({ x: 12, z: 9 }) // right wall
    expect(moveToWall(a, b, 6, 6)).toBeNull() // not on a wall
  })
})

describe('stairs to the attic', () => {
  it('rise along the right-hand wall towards the back, inside the room, clear of the windows and the door', () => {
    const p = planRoom(12, 12)
    const { foot, steps } = stairsOf(p)
    expect(steps).toHaveLength(3)
    expect(steps[0]).toBe(foot)
    for (const s of steps) expect(p.kindAt(s.x, s.z)).toBe('floor')
    // each step higher and further back, against the wall on the right
    for (let i = 1; i < steps.length; i++) {
      expect(steps[i]!.h).toBeGreaterThan(steps[i - 1]!.h)
      expect(steps[i]!.z).toBe(steps[i - 1]!.z - 1)
    }
    expect(p.kindAt(foot.x + 1, foot.z)).toBe('wall')
    // you can walk up to the foot from the front
    expect(p.kindAt(foot.x, foot.z + 1)).toBe('floor')
    const windows = windowsOf(p)
    for (const s of steps) for (const w of windows) expect(Math.abs(s.x - w.x) + Math.abs(s.z - w.z)).toBeGreaterThan(1)
  })

  it('come up through a hatch in the attic floor, by the back wall', () => {
    const a = planRoom(10, 8)
    const h = hatchOf(a)
    expect(a.kindAt(h.x, h.z)).toBe('floor')
    expect(a.kindAt(h.x, h.z - 1)).toBe('wall')
    expect(a.kindAt(h.x - 1, h.z)).toBe('floor')
  })
})
