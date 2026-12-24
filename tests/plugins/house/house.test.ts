import { describe, expect, it } from 'vitest'
import {
  approach,
  atticWell,
  basementStairs,
  basementWell,
  behind,
  mayOrder,
  moveToWall,
  nearest,
  nearestClear,
  onSteps,
  payment,
  planRoom,
  stairsUp,
  wayLength,
  windowsOf,
  type Steps,
} from '../../../src/plugins/house/room'
import { fits, topmost, type Placed } from '../../../src/plugins/decor/layers'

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

describe('stairs between the floors', () => {
  const levels = [
    { room: planRoom(10, 10), attic: null, basement: planRoom(8, 8) },
    { room: planRoom(12, 12), attic: planRoom(10, 8), basement: planRoom(10, 10) },
  ]
  const all = levels.flatMap(({ room, attic, basement }) => [
    { p: room, st: basementWell(room, 0.75, 4) },
    { p: basement, st: basementStairs(basement, 3, 4) },
    ...(attic ? [{ p: room, st: stairsUp(room, 4, 5) }, { p: attic, st: atticWell(attic, 0.8, 4) }] : []), // prettier-ignore
  ])
  const cellsOf = (st: Steps) => [...st.cells, ...(st.landing ? [st.landing] : [])]

  it('lie inside the room in a row, against a wall, with a free cell before them', () => {
    for (const { p, st } of all) {
      for (const c of [...cellsOf(st), st.beside]) expect(p.kindAt(c.x, c.z)).toBe('floor')
      for (const c of cellsOf(st)) expect(p.kindAt(c.x + st.wall.x, c.z + st.wall.z)).toBe('wall')
      const way = [st.beside, ...cellsOf(st)]
      for (let i = 1; i < way.length; i++) expect([way[i]!.x - way[i - 1]!.x, way[i]!.z - way[i - 1]!.z]).toEqual([st.dir.x, st.dir.z])
      // one gets to that cell: from the side that is not the wall
      for (const c of approach(st)) expect(p.kindAt(c.x, c.z)).toBe('floor')
    }
  })

  it('never meet each other, the door or a window that is drawn', () => {
    const { room } = levels[1]!
    const up = stairsUp(room, 4, 5)
    const down = basementWell(room, 0.75, 4)
    const key = (c: { x: number; z: number }) => `${c.x},${c.z}`
    const cells = [...cellsOf(up), ...approach(up), ...cellsOf(down), ...approach(down)].map(key)
    expect(new Set(cells).size).toBe(cells.length)
    expect(cells).not.toContain(key({ x: room.door.x, z: room.door.z - 1 }))
    const hidden = behind(up)
    const left = windowsOf(room, hidden)
    expect(left).toHaveLength(3)
    for (const w of left) expect(hidden.map(key)).not.toContain(key(w))
  })

  it('go on the same way from floor to floor', () => {
    for (const { room, attic, basement } of levels) {
      const down = basementWell(room, 0.75, 4)
      const below = basementStairs(basement, 3, 4)
      expect([down.dir.x + below.dir.x, down.dir.z + below.dir.z]).toEqual([0, 0])
      expect(down.wall).toEqual(below.wall)
      if (!attic) continue
      const up = stairsUp(room, 4, 5)
      const above = atticWell(attic, 0.8, 4)
      expect([up.dir.x + above.dir.x, up.dir.z + above.dir.z]).toEqual([0, 0])
      expect(up.wall).toEqual(above.wall)
    }
  })

  it('carry one evenly from the floor to the landing, and down a well', () => {
    const at = { x: 0, y: 0, z: 0 }
    const up = stairsUp(levels[1]!.room, 4, 5)
    onSteps(up, 0, at)
    expect([at.x, at.y, at.z]).toEqual([up.beside.x + 0.5, 0, up.beside.z + 0.5])
    onSteps(up, wayLength(up), at)
    expect([at.x, at.y, at.z]).toEqual([up.landing!.x + 0.5, 4, up.landing!.z + 0.5])
    let last = 0
    for (let s = 0; s <= wayLength(up); s += 0.1) {
      onSteps(up, s, at)
      expect(at.y - last).toBeGreaterThanOrEqual(0)
      expect(at.y - last).toBeLessThan(0.1)
      last = at.y
    }
    const down = basementWell(levels[0]!.room, 0.75, 4)
    onSteps(down, wayLength(down), at)
    expect(at.y).toBeLessThan(-2)
  })

  it('find things in their way the nearest free place', () => {
    const p = levels[0]!.room
    const free = (x: number, z: number) => p.kindAt(x, z) === 'floor' && x > p.x0 + 1
    expect(nearest(p.x0 + 1, p.z0 + 4, p, free)).toEqual({ x: p.x0 + 2, z: p.z0 + 4 })
    expect(nearest(p.x0 + 1, p.z0 + 4, p, () => false)).toBeNull()
  })

  it('never to a place that must stay clear itself (the way to the stairs, the step at a door)', () => {
    const p = levels[0]!.room
    const clear = [{ x: p.x0 + 2, z: p.z0 + 4 }]
    const free = (x: number, z: number) => p.kindAt(x, z) === 'floor' && x > p.x0 + 1
    expect(nearestClear(p.x0 + 1, p.z0 + 4, p, clear, free)).not.toEqual(clear[0])
    expect(nearestClear(p.x0 + 1, p.z0 + 4, p, clear, free)).toEqual({ x: p.x0 + 2, z: p.z0 + 3 })
    expect(nearestClear(p.x0 + 1, p.z0 + 4, p, [], free)).toEqual(clear[0])
  })

  it('nor into a doorway: an open cell of the wall is no place for a chair', () => {
    const p = levels[0]!.room
    // a thing on the step at a door in the back wall; everything is free, the doorway too
    const step = { x: p.x0 + p.w - 2, z: p.z0 + 1 }
    const to = nearestClear(step.x, step.z, p, [step], () => true)!
    expect(p.kindAt(to.x, to.z)).toBe('floor')
    expect(to).not.toEqual({ x: step.x, z: p.z0 })
  })
})

describe('ordering the next house', () => {
  it('takes a next level, no loan unpaid and no works under way', () => {
    expect(mayOrder(0, -1, true)).toBe('ok')
    expect(mayOrder(0, -1, false)).toBe('max')
    expect(mayOrder(500, -1, true)).toBe('debt')
    expect(mayOrder(0, 12, true)).toBe('busy')
  })
})
