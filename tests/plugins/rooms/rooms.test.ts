import { describe, expect, it } from 'vitest'
import { MeshBuilder } from '../../../src/plugins/rooms/geometry'
import { buildCutFlight, buildFlight, buildWell } from '../../../src/plugins/rooms/stairs'
import { Config } from '../../../src/plugins/rooms/config'
import { cutAway, dayBlend, facesCamera, floorShade, openingTop, planWalls, sideOf, wainscotTop, wallPieces } from '../../../src/plugins/rooms/shell'

const box = { x0: 10, z0: 20, w: 8, d: 6 }

describe('room shell', () => {
  it('cuts long faces at whole blocks, so that they bend with the world as their neighbours do', () => {
    const b = new MeshBuilder()
    b.box([10.7, 7, 21], [14.3, 8, 21.3], [], (y) => (y > 7.5 ? 1 : 0.5))
    const xs = new Set(b.pos.filter((_, i) => i % 3 === 0).map((x) => Math.round(x * 1000) / 1000))
    expect([...xs].sort((m, n) => m - n)).toEqual([10.7, 11, 12, 13, 14, 14.3])
    // the same box still: its area, its shade by height
    let area = 0
    for (let i = 0; i < b.idx.length; i += 3) {
      const [p, q, r] = [0, 1, 2].map((k) => b.pos.slice(b.idx[i + k]! * 3, b.idx[i + k]! * 3 + 3))
      const [u, v] = [q!.map((c, k) => c - p![k]!), r!.map((c, k) => c - p![k]!)]
      area += Math.hypot(u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!) / 2
    }
    expect(area).toBeCloseTo(2 * (3.6 * 1 + 3.6 * 0.3 + 1 * 0.3), 4)
    b.col.forEach((c, i) => i % 3 === 0 && expect(c).toBeCloseTo(b.pos[i + 1]! > 7.5 ? 1 : 0.5, 5))
  })

  it('slants the upper edge of a moulding, facing the room from any wall', () => {
    for (const alongX of [true, false])
      for (const into of [1, -1] as const) {
        const b = new MeshBuilder()
        b.moulding(alongX, 2, 3, 5, 5.17, 10, into, 0.05)
        const across = alongX ? 2 : 0
        expect(Math.max(...b.pos.filter((_, i) => i % 3 === 1))).toBeCloseTo(5.17)
        for (let i = 0; i < b.idx.length; i += 3) {
          const [p, q, r] = [0, 1, 2].map((k) => b.pos.slice(b.idx[i + k]! * 3, b.idx[i + k]! * 3 + 3))
          const [u, v] = [q!.map((c, k) => c - p![k]!), r!.map((c, k) => c - p![k]!)]
          const n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!]
          // wound towards the room, and lit from the side it faces
          expect(n[across]! * into).toBeGreaterThan(0)
          const lit = b.nor.slice(b.idx[i]! * 3, b.idx[i]! * 3 + 3)
          expect(n[0]! * lit[0]! + n[1]! * lit[1]! + n[2]! * lit[2]!).toBeCloseTo(Math.hypot(...n), 5)
        }
      }
  })

  it('puts walls on the inner side of the ring, north and south closing the corners', () => {
    const runs = planWalls(box, [], [], 0.3)
    const by = Object.fromEntries(runs.map((r) => [r.side, r]))
    expect(by.north!.plane).toBe(21)
    expect(by.south!.plane).toBe(25)
    expect(by.west!.plane).toBe(11)
    expect(by.east!.plane).toBe(17)
    expect(by.north!.from).toBeCloseTo(10.7)
    expect(by.north!.to).toBeCloseTo(17.3)
    expect([by.west!.from, by.west!.to]).toEqual([21, 25])
  })

  it('finds the side of a ring cell and merges neighbouring openings', () => {
    expect(sideOf(box, 13, 20)).toBe('north')
    expect(sideOf(box, 10, 22)).toBe('west')
    expect(sideOf(box, 12, 22)).toBeNull()
    const runs = planWalls(
      box,
      [
        { x: 13, z: 25 },
        { x: 14, z: 25 },
      ],
      [
        { x: 12, z: 20 },
        { x: 15, z: 20 },
        { x: 10, z: 23 },
      ],
      0.3,
    )
    const by = Object.fromEntries(runs.map((r) => [r.side, r]))
    expect(by.south!.openings).toEqual([{ kind: 'door', a: 13, b: 15 }])
    expect(by.north!.openings).toEqual([
      { kind: 'window', a: 12, b: 13 },
      { kind: 'window', a: 15, b: 16 },
    ])
    expect(by.west!.openings).toEqual([{ kind: 'window', a: 23, b: 24 }])
  })

  it('builds walls around openings: below and above a window, above a door', () => {
    const runs = planWalls(box, [{ x: 13, z: 25 }], [{ x: 12, z: 20 }], 0.3)
    const north = runs.find((r) => r.side === 'north')!
    const pieces = wallPieces(north, 4, { top: 2.3 }, { sill: 1, top: 2.6 })
    expect(pieces).toEqual([
      { a: north.from, b: 12, y0: 0, y1: 4 },
      { a: 12, b: 13, y0: 0, y1: 1 },
      { a: 12, b: 13, y0: 2.6, y1: 4 },
      { a: 13, b: north.to, y0: 0, y1: 4 },
    ])
    const south = runs.find((r) => r.side === 'south')!
    expect(wallPieces(south, 4, { top: 2.3 }, { sill: 1, top: 2.6 })).toContainEqual({ a: 13, b: 14, y0: 2.3, y1: 4 })
    // a low wall: nothing above the door
    expect(wallPieces(south, 0.5, { top: 0.5 }, { sill: 0.5, top: 0.5 }).filter((p) => p.a === 13)).toEqual([])
  })

  it('cuts a door at 120 % of the player and windows between table and door top', () => {
    const cfg = Config.parse({})
    expect(cfg.doorTop).toBe(1.68)
    expect([cfg.sill, cfg.windowTop, cfg.lampHeight, cfg.knobHeight]).toEqual([0.85, 1.95, 2, 0.45])
    const south = planWalls(box, [{ x: 13, z: 25 }], [{ x: 12, z: 20 }], 0.3).find((r) => r.side === 'south')!
    expect(wallPieces(south, 3, { top: cfg.doorTop }, { sill: cfg.sill, top: cfg.windowTop })).toContainEqual({ a: 13, b: 14, y0: 1.68, y1: 3 })
  })

  it('panels a wall no higher than the window sill, nor than the wall itself', () => {
    expect(wainscotTop(1.25, 3, 0.85)).toBe(0.85)
    expect(wainscotTop(0.7, 3, 0.85)).toBe(0.7)
    expect(wainscotTop(1.25, 0.55, 0.85)).toBe(0.55)
  })

  it('never cuts a door above its wall', () => {
    const cfg = Config.parse({})
    const south = planWalls(box, [{ x: 13, z: 25 }], [{ x: 12, z: 20 }], 0.3).find((r) => r.side === 'south')!
    const low = cfg.lowHeight
    expect(openingTop(low, cfg.doorTop)).toBe(low)
    expect(openingTop(3, cfg.doorTop)).toBe(cfg.doorTop)
    expect(wallPieces(south, low, { top: openingTop(low, cfg.doorTop) }, { sill: low, top: low }).filter((p) => p.a === 13)).toEqual([])
  })

  it('knows which walls stand between the room and the camera', () => {
    const runs = planWalls(box, [], [], 0.3)
    const near = (yaw: number) =>
      runs
        .filter((r) => facesCamera(r.out, yaw))
        .map((r) => r.side)
        .sort()
    expect(near(45)).toEqual(['east', 'south'])
    expect(near(225)).toEqual(['north', 'west'])
  })

  it('darkens the floor towards the walls, most in the corners', () => {
    expect(floorShade(box, 11, 21, 1.5)).toBe(1)
    expect(floorShade(box, 14, 23, 1.5)).toBe(0)
    expect(floorShade(box, 11.75, 23, 1.5)).toBeCloseTo(0.5)
  })

  it('blends along the day, round midnight too', () => {
    const keys = [{ h: 6 }, { h: 12 }, { h: 20 }]
    expect(dayBlend(keys, 9)).toEqual({ i: 0, j: 1, k: 0.5 })
    const night = dayBlend(keys, 1)
    expect([night.i, night.j]).toEqual([2, 0])
    expect(night.k).toBeCloseTo(0.5)
  })

  it('lets clicks through the walls drawn low, not the floor under them or the far walls', () => {
    const box = { x0: 10, z0: 20, w: 6, d: 5 }
    const low = new Set(['south', 'east'] as const)
    // the south wall (z = 24), corners included, from the floor up
    expect(cutAway(box, 9, low, 12, 9, 24)).toBe(true)
    expect(cutAway(box, 9, low, 10, 11, 24)).toBe(true)
    expect(cutAway(box, 9, low, 15, 12, 24)).toBe(true)
    // the east wall between the corners
    expect(cutAway(box, 9, low, 15, 10, 22)).toBe(true)
    // the floor block under a low wall stays, as do the far walls, the room and outside
    expect(cutAway(box, 9, low, 12, 8, 24)).toBe(false)
    expect(cutAway(box, 9, low, 12, 10, 20)).toBe(false)
    expect(cutAway(box, 9, low, 10, 10, 22)).toBe(false)
    expect(cutAway(box, 9, low, 12, 9, 22)).toBe(false)
    expect(cutAway(box, 9, low, 12, 9, 25)).toBe(false)
    expect(cutAway(box, 9, low, 16, 9, 22)).toBe(false)
    expect(cutAway(box, 9, new Set(), 12, 9, 24)).toBe(false)
  })
})

describe('stairs', () => {
  const sizes = { steps: 3, tread: 0.07, nosing: 0.03, rail: 0.8, post: 0.1, stringer: 0.28 }
  const builders = () => ({ body: new MeshBuilder(), tread: new MeshBuilder(), trim: new MeshBuilder(), rail: new MeshBuilder(), shaft: new MeshBuilder() })
  const lines = [
    { cells: [0, 1, 2, 3, 4].map((i) => ({ x: 20 - i, z: 30 })), dir: { x: -1, z: 0 }, wall: { x: 0, z: -1 } },
    { cells: [0, 1, 2, 3].map((i) => ({ x: 20, z: 30 - i })), dir: { x: 0, z: -1 }, wall: { x: -1, z: 0 } },
    { cells: [0, 1, 2, 3].map((i) => ({ x: 20, z: 30 + i })), dir: { x: 0, z: 1 }, wall: { x: -1, z: 0 } },
  ]
  /** Every triangle is seen from the side its normal points to. */
  const sound = (b: MeshBuilder) => {
    const p = (i: number) => b.pos.slice(i * 3, i * 3 + 3) as [number, number, number]
    for (let i = 0; i < b.idx.length; i += 3) {
      const [a, c, d] = [p(b.idx[i]!), p(b.idx[i + 1]!), p(b.idx[i + 2]!)]
      const u = c.map((v, k) => v - a[k]!)
      const v = d.map((w, k) => w - a[k]!)
      const n = b.nor.slice(b.idx[i]! * 3, b.idx[i]! * 3 + 3)
      const cross = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!]
      expect(cross[0]! * n[0]! + cross[1]! * n[1]! + cross[2]! * n[2]!).toBeGreaterThanOrEqual(0)
    }
  }
  /** Heights of the faces looking up. */
  const tops = (b: MeshBuilder) =>
    [...new Set(b.pos.filter((_, i) => i % 3 === 1 && b.nor[i]! > 0.99).map((y) => Math.round(y * 1000) / 1000))].sort((m, n) => m - n)

  it('rise in equal steps to the landing, whole in their cells', () => {
    for (const line of lines)
      for (const closed of [true, false]) {
        const supports: number[] = []
        const b = { ...builders(), support: (_x0: number, _x1: number, _z0: number, _z1: number, y: number) => supports.push(y) }
        buildFlight(b, line, 9, 4, closed, sizes)
        for (const k of ['body', 'tread', 'trim', 'rail'] as const) sound(b[k])
        const ys = tops(b.tread)
        expect(ys).toHaveLength(line.cells.length * 3)
        for (let i = 1; i < ys.length; i++) expect(ys[i]! - ys[i - 1]!).toBeCloseTo(4 / (line.cells.length * 3), 2)
        expect(ys.at(-1)).toBe(13)
        expect(supports).toHaveLength(line.cells.length * sizes.steps + 1)
        expect([...new Set(supports.map((y) => Math.round(y * 1000) / 1000))]).toEqual(ys)
        // across: within the row of cells, nothing through the wall
        const across = line.dir.x ? 2 : 0
        const from = line.dir.x ? 30 : 20
        for (const k of ['body', 'tread', 'trim', 'rail'] as const)
          for (let i = across; i < b[k].pos.length; i += 3) {
            expect(b[k].pos[i]).toBeGreaterThanOrEqual(from - 1e-9)
            expect(b[k].pos[i]).toBeLessThanOrEqual(from + 1 + 1e-9)
          }
        expect(b.body.empty).toBe(!closed)
      }
  })

  it('are cut low with their wall', () => {
    const b = builders()
    buildCutFlight(b, lines[0]!, 9, 4, 0.55, sizes)
    // (there are stairs to look at, and they do come up to the cut)
    expect(b.tread.empty).toBe(false)
    expect(b.trim.empty).toBe(false)
    const top = Math.max(...Array.from(b.tread.pos).filter((_, i) => i % 3 === 1))
    expect(top).toBeGreaterThan(9)
    for (const k of ['body', 'tread', 'trim'] as const) {
      sound(b[k])
      for (let i = 1; i < b[k].pos.length; i += 3) expect(b[k].pos[i]).toBeLessThanOrEqual(9.6)
    }
  })

  it('go down into the dark in a well, never past its bottom', () => {
    const b = builders()
    buildWell(b, lines[2]!, 9, 0.75, 2.2, 0.1, sizes)
    for (const k of ['body', 'tread', 'trim', 'rail', 'shaft'] as const) sound(b[k])
    const ys = tops(b.tread)
    expect(ys.at(-1)).toBe(8.75)
    expect(Math.min(...b.body.pos.filter((_, i) => i % 3 === 1))).toBeCloseTo(6.8)
    expect(Math.min(...b.shaft.col)).toBeCloseTo(0.1)
    expect(Math.max(...b.shaft.col)).toBe(1)
  })

  it('let clicks through where they are cut away', () => {
    const stairs = [{ side: 'north' as const, cells: [{ x: 12, z: 21 }] }]
    expect(cutAway(box, 9, new Set(['north'] as const), 12, 11, 21, stairs)).toBe(true)
    expect(cutAway(box, 9, new Set(['south'] as const), 12, 11, 21, stairs)).toBe(false)
    expect(cutAway(box, 9, new Set(['north'] as const), 13, 11, 22, stairs)).toBe(false)
  })
})
