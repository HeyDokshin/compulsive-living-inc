import { EngineConfigSchema } from '../../../src/engine/engineConfig'
import { landParams } from '../../../src/engine/render/look'
import { shapeBed } from '../../../src/engine/render/surfaceGrid'
import { describe, expect, it } from 'vitest'
import { cornerMask, edgeAt } from '../../../src/engine/world/land/contour'
import { buildHillField, HILL_SLICE_PAD, sliceHillField } from '../../../src/engine/world/land/hills'
import { meshLand, type LandInput } from '../../../src/engine/world/land/landMesher'
import { bankRun, bankRunAt, clearOfLand } from '../../../src/engine/world/land/bank'
import { SIDE_MARK } from '../../../src/engine/world/land/landFaces'
import { DRY, FILM_END, SHORE_FILL } from '../../../src/engine/world/land/landParams'
import { GRASS, HILL_PARAMS, land0, landChunk, SAND, table, WATER } from './landFixtures'

const H = 12

/** A chunk of a world given by a block function over world coordinates. */
const chunk = (cx: number, block: (x: number, y: number, z: number) => number, r: LandInput['land'] = land0) => landChunk(H, cx, block, r)

// ground up to y 4 (stands at 5), a 6×6 plateau one higher across the chunk border at x 16, a single block
const land = (x: number, y: number, z: number) => {
  if (y <= 4) return GRASS
  if (y === 5 && x >= 13 && x < 19 && z >= 5 && z < 11) return GRASS
  if (y === 5 && x === 4 && z === 12) return GRASS
  return 0
}

describe('the land', () => {
  const a = meshLand(chunk(0, land)).opaque
  const b = meshLand(chunk(1, land)).opaque

  it('keeps plateaus flat on top and rounds their outline', () => {
    const tops: number[] = []
    for (let i = 0; i < a.position.length; i += 3) {
      const x = a.position[i]!
      const z = a.position[i + 2]!
      if (x > 14 && x < 15.5 && z > 7 && z < 9) tops.push(a.position[i + 1]!)
    }
    expect(tops.length).toBeGreaterThan(0)
    expect(Math.max(...tops)).toBeCloseTo(6, 0)
    // the plateau's corner at (13, 5) is cut round: nothing stands at full height right there
    let corner = 0
    for (let i = 0; i < a.position.length; i += 3) if (Math.hypot(a.position[i]! - 13, a.position[i + 2]! - 5) < 0.25 && a.position[i + 1]! > 5.8) corner++
    expect(corner).toBe(0)
  })

  it('keeps a single block', () => {
    let high = 0
    for (let i = 0; i < a.position.length; i += 3)
      if (Math.abs(a.position[i]! - 4.5) < 0.6 && Math.abs(a.position[i + 2]! - 12.5) < 0.6 && a.position[i + 1]! > 5.4) high++
    expect(high).toBeGreaterThan(0)
  })

  it('keeps a dug hole open, alone or in a row', () => {
    const dug = (x: number, y: number, z: number) => (y === 4 && ((x === 8 && z === 2) || (z === 14 && x >= 6 && x < 9)) ? 0 : land(x, y, z))
    const m = meshLand(chunk(0, dug)).opaque
    for (const [hx, hz] of [
      [8.5, 2.5],
      [7.5, 14.5],
    ] as const) {
      let low = Infinity
      let high = -Infinity
      for (let i = 0; i < m.position.length; i += 3) {
        if (Math.hypot(m.position[i]! - hx, m.position[i + 2]! - hz) > 0.25) continue
        low = Math.min(low, m.position[i + 1]!)
        high = Math.max(high, m.position[i + 1]!)
      }
      expect(low).toBeCloseTo(4, 0)
      expect(high).toBeLessThan(4.6)
    }
  })

  it('meets the next chunk without a seam', () => {
    // vertices on the shared border of A (x ≈ 16) are vertices of B (x ≈ 0) too
    const key = (x: number, y: number, z: number) => `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`
    const inB = new Set<string>()
    for (let i = 0; i < b.position.length; i += 3) inB.add(key(b.position[i]! + 16, b.position[i + 1]!, b.position[i + 2]!))
    let shared = 0
    let border = 0
    for (let t = 0; t < a.index.length; t++) {
      const v = a.index[t]!
      const x = a.position[v * 3]!
      if (x < 15.9) continue
      border++
      if (inB.has(key(x, a.position[v * 3 + 1]!, a.position[v * 3 + 2]!))) shared++
    }
    expect(border).toBeGreaterThan(0)
    expect(shared).toBe(border)
  })

  it('colors tops and sides, and tags detail slots', () => {
    let top = 0
    let side = 0
    let turf = 0
    for (let v = 0; v < a.color.length / 3; v++) {
      if (a.normal[v * 3 + 1]! > 0.95) {
        top++
        expect(a.detail![v]).toBe(0)
        expect(a.color[v * 3 + 1]).toBeGreaterThan(a.color[v * 3]!) // green
      } else if (a.bank![v]! >= 1) {
        // the turf hangs over the bare side, which says so in its slot's fraction
        if (a.detail![v] === a.mat2![v * 2]) continue
        turf++
        expect(a.detail![v]).toBe(0)
        expect(a.mat2![v * 2]).toBeCloseTo(1 + SIDE_MARK)
      }
    }
    // walls stand up: many triangles face sideways
    for (let t = 0; t < a.index.length; t += 3) {
      const p = [0, 1, 2].map((j) => a.index[t + j]! * 3)
      const u = [0, 1, 2].map((c) => a.position[p[1]! + c]! - a.position[p[0]! + c]!)
      const w = [0, 1, 2].map((c) => a.position[p[2]! + c]! - a.position[p[0]! + c]!)
      const n = [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!]
      if (Math.abs(n[1]!) / (Math.hypot(n[0]!, n[1]!, n[2]!) || 1) < 0.3) side++
    }
    expect(top).toBeGreaterThan(100)
    expect(turf).toBeGreaterThan(0)
    expect(side).toBeGreaterThan(10)
  })

  it('draws water where it meets air, not inside the bed', () => {
    const pond = (x: number, y: number, z: number) => (y <= 3 ? GRASS : y === 4 && (x < 6 || x > 10 || z < 6 || z > 10) ? GRASS : y === 4 ? WATER : 0)
    const out = meshLand(chunk(0, pond))
    const w = out.transparent
    expect(w.index.length).toBeGreaterThan(0)
    for (let v = 0; v < w.position.length / 3; v++) {
      // the water surface: lowered a little under the brim, never down at the bed
      expect(w.position[v * 3 + 1]).toBeGreaterThan(4.5)
    }
  })

  describe('borders between materials', () => {
    const organic = { ...land0, edgeWarp: 0.45, edgeScale: 0.35 }
    // a lawn and a beach, the border a straight line along x = 24 (inside chunk 1)
    const beach = (x: number, y: number) => (y <= 4 ? (x >= 24 ? SAND : GRASS) : 0)
    const m = meshLand(chunk(1, beach, organic)).opaque
    /** Which material a top vertex shows (as the shader decides, without the fine noise). */
    const shows = (v: number) => {
      const lo = m.detail![v]!
      const hi = m.mat2![v * 2]!
      return m.mat2![v * 2 + 1]! > 0.5 ? hi : lo
    }

    it('gives every vertex a pair of materials and the share of the second', () => {
      // (a perfectly flat chunk has a surface too)
      expect(m.position.length).toBeGreaterThan(0)
      expect(m.color2!.length).toBe(m.color.length)
      expect(m.mat2!.length).toBe((m.position.length / 3) * 2)
      for (let v = 0; v < m.position.length / 3; v++) {
        const t = m.mat2![v * 2 + 1]!
        expect(t).toBeGreaterThanOrEqual(0)
        expect(t).toBeLessThanOrEqual(1)
      }
    })

    it('lets the border wander off the block grid, and keeps far ground its own', () => {
      let grassOnSand = 0
      let sandOnGrass = 0
      for (let v = 0; v < m.position.length / 3; v++) {
        if (m.normal[v * 3 + 1]! < 0.95) continue
        const x = m.position[v * 3]! + 16
        const slot = shows(v)
        if (x < 21) expect(slot).toBe(0) // grass
        if (x > 27) expect(slot).toBe(2) // sand
        if (x > 24.1 && slot === 0) grassOnSand++
        if (x < 23.9 && slot === 2) sandOnGrass++
      }
      // tongues both ways: not a ruler line on the cells
      expect(grassOnSand).toBeGreaterThan(0)
      expect(sandOnGrass).toBeGreaterThan(0)
    })

    it('draws the same borders every time and across chunk borders', () => {
      const again = meshLand(chunk(1, beach, organic)).opaque
      expect([...again.mat2!]).toEqual([...m.mat2!])
      expect([...again.color2!]).toEqual([...m.color2!])
      // chunk 2 shares the border x = 32 with chunk 1: the same pair and share there
      const next = meshLand(chunk(2, beach, organic)).opaque
      // (a point has a vertex for each pair drawn round it)
      const says = (g: typeof m, v: number, x: number) =>
        [x, g.position[v * 3 + 1]!, g.position[v * 3 + 2]!, g.detail![v]!, g.mat2![v * 2]!, g.mat2![v * 2 + 1]!].map((c) => c.toFixed(3)).join()
      const there = new Set(Array.from({ length: next.position.length / 3 }, (_, v) => says(next, v, next.position[v * 3]! + 16)))
      let shared = 0
      for (let v = 0; v < m.position.length / 3; v++) {
        // (the last samples of this chunk are the first of the next)
        if (m.position[v * 3]! < 16.1) continue
        shared++
        expect(there.has(says(m, v, m.position[v * 3]!))).toBe(true)
      }
      expect(shared).toBeGreaterThan(0)
    })
  })
})

describe('water depth and wet shores', () => {
  // ground up to y 2 (stands at 3); a pond 2 deep over x 4…11, z 4…11 (bed at 1, surface at 3); a shallow shelf x 4…5
  const pond = (x: number, y: number, z: number) => {
    const inPond = x >= 4 && x < 12 && z >= 4 && z < 12
    const bed = x < 6 ? 2 : 1
    if (!inPond) return y <= 3 ? GRASS : 0
    if (y < bed) return SAND
    if (y <= 3) return WATER
    return 0
  }
  const out = meshLand(chunk(0, pond))

  it('tells the water how deep it is over its bed', () => {
    const w = out.transparent
    expect(w.wetness).toBeDefined()
    let deep = 0
    let shallow = 0
    for (let v = 0; v < w.position.length / 3; v++) {
      if (w.normal[v * 3 + 1]! < 0.5) continue
      const x = w.position[v * 3]!
      const z = w.position[v * 3 + 2]!
      if (x > 8 && x < 11 && z > 6 && z < 10) deep = Math.max(deep, w.wetness![v * 2]!)
      if (x > 4.6 && x < 5.4 && z > 6 && z < 10) shallow = Math.max(shallow, w.wetness![v * 2]!)
    }
    expect(deep).toBeGreaterThan(shallow)
    expect(deep).toBeGreaterThanOrEqual(1.5)
  })

  it('tells the water how far off its edge it is, up to half a block out', () => {
    const w = out.transparent
    const off = (from: number, to: number) => {
      const found: number[] = []
      for (let v = 0; v < w.position.length / 3; v++) {
        const [x, z] = [w.position[v * 3]!, w.position[v * 3 + 2]!]
        // (the western shore, x 4)
        if (w.normal[v * 3 + 1]! > 0.5 && z > 6 && z < 10 && x >= from && x <= to) found.push(w.color[v * 3 + 1]!)
      }
      return found
    }
    expect(Math.max(...off(3, 3.6))).toBeLessThan(0.2)
    expect(Math.max(...off(3.7, 3.95))).toBeLessThan(0.5)
    expect(Math.min(...off(4.1, 4.3))).toBeGreaterThan(0.5)
    expect(Math.min(...off(5.2, 9))).toBe(1)
    // half way is just where the shader lets the water end
    for (let v = 0; v < w.position.length / 3; v++) {
      const [film, green] = [w.color[v * 3]!, w.color[v * 3 + 1]!]
      if (w.normal[v * 3 + 1]! < 0.5 || Math.abs(green - 0.5) < 1e-6) continue
      expect(green > 0.5, `${film} ${green}`).toBe(film > FILM_END)
    }
  })

  it('marks the drowned bed and the wet bank', () => {
    const g = out.opaque
    let drowned = 0
    let wetBank = 0
    let dryFar = 0
    for (let v = 0; v < g.position.length / 3; v++) {
      if (g.normal[v * 3 + 1]! < 0.7) continue
      const x = g.position[v * 3]!
      const z = g.position[v * 3 + 2]!
      const [under, wet] = [g.wetness![v * 2]!, g.wetness![v * 2 + 1]!]
      if (x > 8 && x < 11 && z > 6 && z < 10) drowned = Math.max(drowned, under)
      if (x > 2.5 && x < 3.6 && z > 6 && z < 10) wetBank = Math.max(wetBank, wet)
      if (x < 1 && z < 1) dryFar = Math.max(dryFar, wet, under)
    }
    expect(drowned).toBeGreaterThan(0.5)
    expect(wetBank).toBeGreaterThan(0)
    expect(dryFar).toBe(0)
  })

  it('grows wet towards the water smoothly, the same either side of a chunk border', () => {
    // a staircase of a shore, running on across the border
    const coast = (x: number, y: number, z: number) => (z >= 8 + (Math.floor(x / 3) % 3) ? (y <= 2 ? SAND : y === 3 ? WATER : 0) : y <= 3 ? SAND : 0)
    const near = (cx: number) => {
      const g = meshLand(chunk(cx, coast)).opaque
      const at = new Map<string, number>()
      for (let v = 0; v < g.position.length / 3; v++) {
        const x = g.position[v * 3]! + cx * 16
        // (flat tops only: the heights of slopes differ)
        if (g.normal[v * 3 + 1]! > 0.5)
          at.set(`${x.toFixed(2)},${g.position[v * 3 + 1]!.toFixed(2)},${g.position[v * 3 + 2]!.toFixed(2)}`, g.wetness![v * 2 + 1]!)
      }
      return at
    }
    const [a, b] = [near(0), near(1)]
    let shared = 0
    const steps = new Set<string>()
    for (const [k, w] of a) {
      steps.add(w.toFixed(2))
      const other = b.get(k)
      if (other === undefined) continue
      shared++
      expect(other).toBeCloseTo(w, 4)
    }
    expect(shared).toBeGreaterThan(8)
    expect(steps.size).toBeGreaterThan(15)
  })
  it('knows where the waterline runs over the ground: the depth passes 0 right there', () => {
    const g = out.opaque
    const s = Math.max(...out.transparent.position.filter((_, i) => i % 3 === 1))
    let above = 0
    let below = 0
    for (let v = 0; v < g.position.length / 3; v++) {
      const under = g.wetness![v * 2]!
      if (under < -DRY + 0.01) continue
      expect(under).toBeCloseTo(s - g.position[v * 3 + 1]!, 3)
      if (under < 0) above++
      else below++
    }
    expect(above).toBeGreaterThan(0)
    expect(below).toBeGreaterThan(0)
  })
})

describe('a wall between water and a dry pit', () => {
  // sea from x 9 on, a wall one block thick (x 8), a dry pit behind it (x 4…7), all one block deep
  const wall = (x: number, y: number, z: number) => {
    if (y <= 2) return SAND
    if (y > 3) return 0
    if (x >= 9) return WATER
    return x >= 4 && x < 8 && z >= 3 && z < 13 ? 0 : SAND
  }
  for (const shoreWarp of [0, 0.24]) {
    const m = meshLand(chunk(0, wall, { ...land0, shoreWarp }))

    it(`keeps the water on its own side (shore wander ${shoreWarp})`, () => {
      const w = m.transparent.position
      let west = Infinity
      for (let v = 0; v < w.length / 3; v++) if (w[v * 3 + 2]! > 4 && w[v * 3 + 2]! < 12) west = Math.min(west, w[v * 3]!)
      // under the wall, but not past its middle: the edge over the pit bends down below the water's level
      expect(west).toBeGreaterThan(8.35)
      expect(west).toBeLessThan(8.9)
    })

    it(`leaves the pit dry and the shore wet (shore wander ${shoreWarp})`, () => {
      const g = m.opaque
      let floor = 0
      let face = 0
      let bed = 0
      for (let v = 0; v < g.position.length / 3; v++) {
        const [x, y, z] = [g.position[v * 3]!, g.position[v * 3 + 1]!, g.position[v * 3 + 2]!]
        if (z < 4 || z > 12) continue
        if (x > 4.5 && x < 7.9 && y < 3.6) {
          floor++
          expect(g.wetness![v * 2]!).toBeLessThan(0)
          expect(g.wetness![v * 2 + 1]!).toBeLessThan(0.15)
        }
        // the wall itself, seen from the pit: the water behind it neither tints it nor cuts the snow on it
        if (x > 7.6 && x < 8.25 && y < 3.85) {
          face++
          expect(g.wetness![v * 2]!).toBeLessThan(0)
          expect(g.wetness![v * 2 + 1]!).toBeLessThan(0.15)
        }
        if (x > 9.5 && y < 3.2) bed = Math.max(bed, g.wetness![v * 2]!)
      }
      expect(floor).toBeGreaterThan(20)
      expect(face).toBeGreaterThan(20)
      expect(bed).toBeGreaterThan(0.5)
    })
  }
})

/**
 * The edges of a mesh that no neighbouring triangle shares — cracks — but for those that are meant to be open:
 * the chunk's own border, a bank's foot where there is ground under it, ground that goes on under a terrace.
 */
function openEdges(m: ReturnType<typeof meshLand>['opaque'], height: (x: number, z: number) => number, hills = false): string[] {
  // the level a point stands on: hills only lift the ground, by less than a block
  const level = (y: number) => (hills ? Math.floor(y + 1e-3) : y)
  const at = (v: number) => [m.position[v * 3]!, m.position[v * 3 + 1]!, m.position[v * 3 + 2]!] as const
  // a point as snow leaves it: where it is, and how far it faces up
  const key = (v: number) => [...at(v), m.normal[v * 3 + 1]!].map((c) => c.toFixed(3)).join()
  const edges = new Set<string>()
  const all: Array<[number, number]> = []
  for (let i = 0; i < m.index.length; i += 3)
    for (let s = 0; s < 3; s++) {
      const e: [number, number] = [m.index[i + s]!, m.index[i + ((s + 1) % 3)]!]
      if (key(e[0]) === key(e[1])) continue
      all.push(e)
      edges.add(key(e[0]) + '>' + key(e[1]))
    }
  // where a bank's foot is let down into the bent edge of the ground under it: straight down from its last row
  const plumb = (v: number) => [m.position[v * 3]!, m.position[v * 3 + 2]!].map((c) => c.toFixed(3)).join()
  const feet = new Map<string, number>()
  for (let v = 0; v < m.bank!.length; v++) if (m.bank![v]! > 1) feet.set(plumb(v), Math.max(feet.get(plumb(v)) ?? 0, m.position[v * 3 + 1]!))
  const sunk = (v: number) => feet.get(plumb(v))! > m.position[v * 3 + 1]! + 0.1
  const open: string[] = []
  for (const [a, b] of all) {
    if (edges.has(key(b) + '>' + key(a))) continue
    const [ax, ay, az] = at(a)
    const [bx, by, bz] = at(b)
    const x = (ax + bx) / 2
    const z = (az + bz) / 2
    // the chunk's own border; a bank's foot where there is ground under it; ground that goes on under a terrace
    if (x < 1 || z < 1 || x > 15 || z > 15) continue
    if (m.bank![a]! > 1 && m.bank![b]! > 1 && (sunk(a) || sunk(b))) continue
    const i = Math.floor(x + 0.5)
    const j = Math.floor(z + 0.5)
    const y = hills ? level((ay + by) / 2) : Math.round((ay + by) / 2)
    const land = (l: number) =>
      edgeAt(
        cornerMask((cx, cz) => l < height(cx, cz), i, j),
        x - i,
        z - j,
        { d: 0, nx: 0, nz: 0 },
      ).d
    if (m.bank![a] && m.bank![b] && level(ay) === level(by) && Number.isInteger(level(ay)) && land(y - 1) > land(y) + 0.01) continue
    if (
      edgeAt(
        cornerMask((cx, cz) => y < height(cx, cz), i, j),
        x - i,
        z - j,
        { d: 0, nx: 0, nz: 0 },
      ).d > -1e-4
    )
      continue
    open.push(`${key(a)} > ${key(b)}`)
  }
  return open
}

describe('terraces', () => {
  // a straight step two blocks high along x = 8 (world), into chunk 1 along z = 8 in the second
  const step = (x: number, y: number) => (y <= 4 || (y <= 6 && x < 8) ? GRASS : 0)
  const m = meshLand(chunk(0, step)).opaque
  const rows = [...Array(m.position.length / 3).keys()].filter((v) => m.bank![v]! >= 1 && Math.abs(m.position[v * 3 + 2]! - 8) < 0.4)

  it('are bare earth all the way where a spade cut them, and turf still where a terrace is as low', () => {
    const pit = (x: number, y: number, z: number) => (y <= 4 && !(y === 4 && x === 8 && z === 8) ? GRASS : 0)
    const low = (x: number, y: number) => (y <= 4 || (y === 5 && x < 8) ? GRASS : 0)
    /** What shows on the banks there: the slot of the stronger material. */
    const shown = (block: (x: number, y: number, z: number) => number, under: number) => {
      const g = meshLand(chunk(0, block)).opaque
      const out: number[] = []
      for (let v = 0; v < g.bank!.length; v++)
        if (
          g.bank![v]! > 0 &&
          g.position[v * 3 + 1]! < under &&
          g.position[v * 3 + 1]! > under - 0.5 &&
          g.position[v * 3 + 2]! > 2 &&
          g.position[v * 3 + 2]! < 14
        )
          out.push(g.mat2![v * 2 + 1]! > 0.5 ? g.mat2![v * 2]! : g.detail![v]!)
      return out
    }
    const cut = shown(pit, 4.8)
    expect(cut.length).toBeGreaterThan(0)
    for (const v of cut) expect(v).toBeCloseTo(1 + 2 * SIDE_MARK)
    const terrace = shown(low, 5.8)
    expect(terrace.length).toBeGreaterThan(0)
    for (const v of terrace) expect(v).toBeLessThanOrEqual(1 + SIDE_MARK + 1e-6)
    expect(terrace).toContain(0)
  })

  it('lean out from their edge, never far', () => {
    expect(rows.length).toBeGreaterThan(0)
    for (const v of rows) {
      expect(m.position[v * 3]!).toBeGreaterThan(7.99)
      expect(m.position[v * 3]!).toBeLessThan(8.43)
      // (its first row is the lip, facing up as the ground there does)
      expect(m.normal[v * 3 + 1]!).toBeLessThan(0.81)
    }
  })

  it('never stand up over the lawn: a bank goes only down and out from the lip, however far that bends', () => {
    const round = landParams(EngineConfigSchema.parse({}).render.terrain)!
    expect(round.lip).toBeGreaterThan(0.25)
    // (a corner of the terrace too: there the ridge showed as dark flaps)
    const corner = (x: number, y: number, z: number) => (y <= 4 || (y <= 6 && x < 8 && z < 8) ? GRASS : 0)
    const g = meshLand(chunk(0, corner, { ...round, swell: 0, shoreWarp: 0, tufts: 0 })).opaque
    let seen = 0
    for (let i = 0; i < g.index.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => g.index[i + k]!) as [number, number, number]
      if (![a, b, c].every((v) => g.bank![v]! >= 1)) continue
      const p = (v: number, d: number) => g.position[v * 3 + d]!
      if (Math.max(p(a, 1), p(b, 1), p(c, 1)) < 5.5) continue
      for (const v of [a, b, c]) expect(p(v, 1)).toBeLessThanOrEqual(7 - round.lip + 1e-5)
      // it faces out of the terrace, as its normals say
      const up = (p(b, 2) - p(a, 2)) * (p(c, 0) - p(a, 0)) - (p(b, 0) - p(a, 0)) * (p(c, 2) - p(a, 2))
      const nx = (p(b, 1) - p(a, 1)) * (p(c, 2) - p(a, 2)) - (p(b, 2) - p(a, 2)) * (p(c, 1) - p(a, 1))
      const nz = (p(b, 0) - p(a, 0)) * (p(c, 1) - p(a, 1)) - (p(b, 1) - p(a, 1)) * (p(c, 0) - p(a, 0))
      if (Math.hypot(nx, up, nz) < 1e-6) continue
      // (but where the turf folds back under its edge: there it faces down)
      if (up > -0.3 * Math.hypot(nx, nz)) expect(nx * g.normal[a * 3]! + nz * g.normal[a * 3 + 2]!).toBeGreaterThan(0)
      seen++
    }
    expect(seen).toBeGreaterThan(50)
    expect(openEdges(g, (x, z) => (x < 8 && z < 8 ? 7 : 5))).toEqual([])
  })

  it('are turf above and bare earth below', () => {
    const high = rows.filter((v) => m.position[v * 3 + 1]! > 6.5)
    const low = rows.filter((v) => m.position[v * 3 + 1]! < 5.3)
    expect(high.length).toBeGreaterThan(0)
    expect(low.length).toBeGreaterThan(0)
    const slot = (v: number) => (m.mat2![v * 2 + 1]! > 0.5 ? m.mat2![v * 2]! : m.detail![v]!)
    for (const v of high) expect(slot(v)).toBe(0)
    for (const v of low) expect(slot(v)).toBeCloseTo(1 + SIDE_MARK)
  })

  describe('as the island has them', () => {
    const round = { ...landParams(EngineConfigSchema.parse({}).render.terrain)!, swell: 0, shoreWarp: 0 }
    // three high: grass, sand under it, grass again; a staircase of an outline
    const layered = (x: number, y: number, z: number) => (y <= 4 ? GRASS : y <= 7 && x + Math.floor(z / 2) < 10 ? (y === 6 ? SAND : GRASS) : 0)
    const living = { ...table, tint: new Uint8Array([0, 1, 0, 0]) }
    const input = { ...chunk(0, layered, round), table: living }
    const g = meshLand(input).opaque

    it('are as light where they begin as the ground that ends there, and of one stone from top to bottom', () => {
      const key = (v: number) => [0, 1, 2].map((c) => g.position[v * 3 + c]!.toFixed(3)).join()
      const lips = new Map<string, number>()
      for (let v = 0; v < g.bank!.length; v++) if (!g.bank![v]) lips.set(key(v), v)
      let met = 0
      const sides = new Set<number>()
      for (let v = 0; v < g.bank!.length; v++) {
        if (!g.bank![v]) continue
        if (g.mat2![v * 2]! % 1 > 0.1) sides.add(Math.round(g.mat2![v * 2]! * 100))
        const top = lips.get(key(v))
        if (top === undefined || g.bank![v]! > 1.01) continue
        met++
        for (let c = 0; c < 3; c++) expect(g.color[v * 3 + c]!).toBeCloseTo(g.color[top * 3 + c]!, 5)
      }
      expect(met).toBeGreaterThan(20)
      expect([...sides]).toEqual([100 + 100 * SIDE_MARK])
    })

    it('close where a higher wall goes on beside a lower one', () => {
      // four, three and two high side by side, and one that turns off at the join
      const height = (x: number, z: number) => (z >= 9 || (z === 8 && x < 6) ? 0 : x < 3 ? 7 : x < 8 ? 8 : x < 12 ? 6 : 7) + 1
      const up = meshLand(chunk(0, (x, y, z) => (y <= 4 || y < height(x, z) ? GRASS : 0), { ...round, tufts: 0 })).opaque
      expect(openEdges(up, (x, z) => Math.max(5, height(x, z)))).toEqual([])
    })

    const DIRT = 4
    // three materials meet: a sand terrace against a higher one of grass
    const height = (x: number, z: number) => (z < 5 || z > 8 || x < 4 || x > 12 ? 5 : x < 10 ? 9 : 7)
    const terraces = (x: number, y: number, z: number) => (y >= height(x, z) ? 0 : y < 5 ? GRASS : x >= 10 ? SAND : y === 8 ? GRASS : DIRT)
    // pits of one, of three and of two deep, between grass and sand
    const depth = (x: number, z: number) => (z === 5 && x === 4 ? 1 : z === 8 && x > 5 && x < 9 ? (x === 7 ? 2 : 1) : z === 11 && x > 5 && x < 9 ? 1 : 0)
    const pits = (x: number, y: number, z: number) => (y >= 5 - depth(x, z) ? 0 : x < 7 ? GRASS : SAND)

    it.each([
      ['three materials meeting', terraces],
      ['pits', pits],
    ])('are lifted by snow as one at a point, whichever pair is drawn there: %s', (_, block) => {
      const four = {
        kind: new Uint8Array([0, 1, 2, 1, 1]),
        tiles: new Float32Array(120),
        liquid: new Uint8Array([0, 0, 1, 0, 0]),
        detailTop: new Int16Array([-1, 0, -1, 2, 3]),
        detailSide: new Int16Array([-1, 1, -1, 2, 3]),
      }
      const m = meshLand({ ...chunk(0, block, { ...round, tufts: 0 }), table: four }).opaque
      const bareSlot = (slot: number) => (Math.abs(slot - Math.round(slot)) > 0.1 ? 1 : 0)
      const lifts = new Map<string, number>()
      let met = 0
      for (let v = 0; v < m.bank!.length; v++) {
        // (as the vertex shader has it: none on bare earth, none on what stands steep)
        const t = m.mat2![v * 2 + 1]!
        const bare = Math.min(1, Math.max(0, (m.bank![v]! - 1) / 0.02)) * (bareSlot(m.detail![v]!) * (1 - t) + bareSlot(m.mat2![v * 2]!) * t)
        const lift = m.normal[v * 3 + 1]! > 0.3 ? Math.max(0, 0.3 - Math.max(0.05, bare)) : 0
        const key = [0, 1, 2].map((c) => m.position[v * 3 + c]!.toFixed(3)).join()
        const other = lifts.get(key)
        lifts.set(key, lift)
        if (other === undefined) continue
        met++
        expect(lift).toBeCloseTo(other, 3)
      }
      expect(met).toBeGreaterThan(100)
    })

    it('stand where the boulders are told they do', () => {
      const cells = { solid: (x: number, y: number, z: number) => layered(x, y, z) !== 0, liquid: () => false }
      const g = meshLand({ ...input, land: { ...round, tufts: 0 } }).opaque
      let seen = 0
      let sum = 0
      for (let v = 0; v < g.bank!.length; v++) {
        const [x, y, z] = [0, 1, 2].map((c) => g.position[v * 3 + c]!) as [number, number, number]
        // (the lip is the ground's)
        if (g.bank![v]! < 1.3 || g.normal[v * 3 + 1]! > 0.4 || x < 1 || z < 1 || x > 15 || z > 15) continue
        const run = bankRunAt(cells, H, Math.floor(y - 1e-6), x, z, bankRun())
        if (run.top !== 8 || y > 6.3) continue
        seen++
        const off = Math.abs(clearOfLand(cells, H, round, x, y - 1e-6, z))
        sum += off
        // (furthest in the staircase's corners, where the wall is drawn evener than its cells)
        expect(off).toBeLessThan(0.3)
      }
      expect(sum / seen).toBeLessThan(0.12)
      expect(seen).toBeGreaterThan(50)
    })

    it('grow tufts out of living turf only', () => {
      const count = (tint: Uint8Array) => meshLand({ ...input, table: { ...living, tint } }).opaque.index.length
      expect(g.index.length).toBeGreaterThan(count(new Uint8Array(4)) + 300)
      // (they hang free: their one material is there twice, all of it the second, and no worn earth lies on them)
      let free = 0
      for (let v = 0; v < g.bank!.length; v++) if (g.detail![v] === g.mat2![v * 2] && g.mat2![v * 2 + 1] === 1) free++
      expect(free).toBeGreaterThan(300)
    })
  })

  it('joins the offshore bed to the submerged edge without a gap when the ground swells', () => {
    const wavy = { ...land0, swell: 0.1, swellScale: 0.22 }
    const island = meshLand(chunk(0, (_x, y) => (y < 4 ? SAND : y < 8 ? WATER : 0), wavy)).opaque
    const pos = new Float32Array(3),
      normal = new Float32Array(3)
    let checked = 0
    for (let v = 0; v < island.position.length; v += 3) {
      if (island.position[v]! > 0.17) continue
      pos.set([island.position[v]!, 4, island.position[v + 2]!])
      shapeBed(pos, normal, 4, wavy.swell, wavy.swellScale)
      expect(pos[1]).toBeCloseTo(island.position[v + 1]!, 5)
      for (let c = 0; c < 3; c++) expect(normal[c]).toBeCloseTo(island.normal[v + c]!, 5)
      shapeBed(pos, normal, 4, 0, wavy.swellScale)
      expect(pos[1]).toBe(4)
      checked++
    }
    expect(checked).toBeGreaterThan(10)
  })

  it('run the swells of the ground through, the same either side of a chunk border', () => {
    const stepZ = (_x: number, y: number, z: number) => (y <= 4 || (y === 5 && z < 8) ? GRASS : 0)
    const wavy = { ...land0, swell: 0.1, swellScale: 0.3 }
    const a = meshLand(chunk(0, stepZ, wavy)).opaque
    const b = meshLand(chunk(1, stepZ, wavy)).opaque
    const key = (x: number, y: number, z: number) => `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`
    const there = new Set<string>()
    for (let v = 0; v < b.position.length; v += 3) there.add(key(b.position[v]! + 16, b.position[v + 1]!, b.position[v + 2]!))
    let edge = 0
    for (let v = 0; v < a.position.length; v += 3) {
      if (a.position[v]! < 16.1) continue
      edge++
      expect(there.has(key(a.position[v]!, a.position[v + 1]!, a.position[v + 2]!))).toBe(true)
    }
    expect(edge).toBeGreaterThan(10)
  })

  it('has no cracks: the ground and its banks share their edges, and snow lifts them alike', () => {
    const height = (x: number, z: number) => {
      // terraces one and two high that meet, a staircase, a pit, two blocks that touch at a corner
      if (x >= 5 && x < 11 && z >= 3 && z < 7) return x < 8 ? 6 : 7
      if (z >= 7 && x + z < 16) return 6 + (x + z < 11 ? 1 : 0)
      if ((x === 12 && z === 10) || (x === 13 && z === 11)) return 6
      if (x === 13 && z === 3) return 3
      if (x + z > 27) return 8
      return 5
    }
    const m = meshLand(chunk(0, (x, y, z) => (y < height(x, z) ? GRASS : 0))).opaque
    expect(openEdges(m, height)).toEqual([])
  })
})

describe('shores drawn off their cells', () => {
  // a pond of 6 × 4 cells across the chunk border at x 16
  const pond = (x: number, y: number, z: number) => (y < 4 ? SAND : y > 4 ? 0 : x >= 13 && x < 19 && z >= 5 && z < 9 ? WATER : GRASS)
  const warped = { ...land0, shoreWarp: 0.24 }
  const points = (cx: number, r: LandInput['land'], block = pond) => {
    const m = meshLand(chunk(cx, block, r)).opaque
    return Array.from({ length: m.position.length / 3 }, (_, i) => [m.position[i * 3]! + cx * 16, m.position[i * 3 + 1]!, m.position[i * 3 + 2]!] as const)
  }

  it('wind a little, and no further than they may', () => {
    const [plain, wound] = [points(0, land0), points(0, warped)]
    expect(wound).toHaveLength(plain.length)
    // (the top of the ground; the bed below also faces the water as a whole)
    const off = plain.map((a, i) => (a[1] > 4.6 ? Math.hypot(a[0] - wound[i]![0], a[2] - wound[i]![2]) : 0))
    expect(Math.max(...off)).toBeGreaterThan(0.05)
    expect(Math.max(...off)).toBeLessThanOrEqual(warped.shoreWarp * SHORE_FILL + 1e-4)
    // inland nothing moves
    expect(plain.filter((a, i) => a[0] <= 9 && off[i] !== 0)).toEqual([])
  })

  it('meet the next chunk', () => {
    const border = (cx: number) =>
      new Set(
        points(cx, warped)
          .filter(([x]) => Math.abs(x - 16.1667) < 0.3)
          .map((q) => q.map((c) => c.toFixed(3)).join()),
      )
    const [a, b] = [border(0), border(1)]
    const both = [...a].filter((q) => b.has(q))
    expect(both.length).toBeGreaterThan(20)
    // whatever lies on the shared line is in both
    const line = (set: Set<string>) => [...set].filter((q) => Math.abs(Number(q.split(',')[0]) - 16.1667) < 0.002)
    expect(line(a).length).toBeGreaterThan(5)
    expect(line(a).sort()).toEqual(line(b).sort())
  })

  it('leave dry land as it is', () => {
    expect(points(0, warped, land)).toEqual(points(0, land0, land))
  })
})

describe('small hills', () => {
  const flatGround = (_x: number, y: number) => (y <= 4 ? GRASS : 0)
  const field = buildHillField({
    sizeX: 64,
    sizeZ: 64,
    isWater: () => false,
    pads: [{ x0: 6, z0: 6, x1: 10, z1: 10 }],
    params: { ...HILL_PARAMS, coverage: 0.9 },
  })
  const withHills = (cx: number, block: (x: number, y: number, z: number) => number, f = field) => {
    const inp = chunk(cx, block, land0)
    inp.hills = sliceHillField(f, cx, 0, 16, 16, HILL_SLICE_PAD)
    return meshLand(inp).opaque
  }

  it('raises open ground smoothly up to ~0.67 blocks and tilts normals', () => {
    const m = withHills(1, flatGround)
    let maxY = 0
    let tilted = 0
    for (let v = 0; v < m.position.length / 3; v++) {
      const y = m.position[v * 3 + 1]!
      if (y > maxY) maxY = y
      if (m.normal[v * 3 + 1]! < 0.999) tilted++
    }
    expect(maxY).toBeGreaterThan(5.2)
    expect(maxY).toBeLessThanOrEqual(5 + HILL_PARAMS.height + 1e-4)
    expect(tilted).toBeGreaterThan(10)
  })

  it('meets the next chunk seamlessly across x = 16', () => {
    const a = withHills(1, flatGround)
    const b = withHills(2, flatGround)
    const key = (x: number, y: number, z: number) => `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`
    const there = new Set<string>()
    for (let v = 0; v < b.position.length / 3; v++) there.add(key(b.position[v * 3]! + 16, b.position[v * 3 + 1]!, b.position[v * 3 + 2]!))
    let shared = 0
    let border = 0
    for (let v = 0; v < a.position.length / 3; v++) {
      const x = a.position[v * 3]!
      if (x < 16.1) continue
      border++
      if (there.has(key(x, a.position[v * 3 + 1]!, a.position[v * 3 + 2]!))) shared++
    }
    expect(border).toBeGreaterThan(5)
    expect(shared).toBe(border)
  })

  it('stays completely flat inside a building pad and at water shorelines', () => {
    const m = withHills(0, flatGround)
    let checked = 0
    for (let v = 0; v < m.position.length / 3; v++) {
      const x = m.position[v * 3]!
      const z = m.position[v * 3 + 2]!
      if (x >= 6 && x <= 10 && z >= 6 && z <= 10) {
        expect(m.position[v * 3 + 1]!).toBeCloseTo(5, 5)
        expect(m.normal[v * 3 + 1]!).toBeCloseTo(1, 5)
        checked++
      }
    }
    expect(checked).toBeGreaterThan(10)

    const pondBlock = (x: number, y: number, z: number) => (y <= 3 ? GRASS : y === 4 && x >= 6 && x < 10 && z >= 6 && z < 10 ? WATER : y === 4 ? GRASS : 0)
    const pondField = buildHillField({
      sizeX: 64,
      sizeZ: 64,
      isWater: (x, z) => x >= 6 && x < 10 && z >= 6 && z < 10,
      params: { ...HILL_PARAMS, coverage: 1, seed: 7 },
    })
    const pm = withHills(0, pondBlock, pondField)
    let rimChecked = 0
    let bankChecked = 0
    for (let v = 0; v < pm.position.length / 3; v++) {
      const x = pm.position[v * 3]!
      const z = pm.position[v * 3 + 2]!
      if (x >= 6 && x <= 10 && z >= 6 && z <= 10 && pm.normal[v * 3 + 1]! > 0.99) {
        expect(pm.position[v * 3 + 1]!).toBeLessThanOrEqual(5.0001)
        rimChecked++
      } else if (x >= 5 && x <= 11 && z >= 5 && z <= 11 && pm.normal[v * 3 + 1]! > 0.99) {
        expect(pm.position[v * 3 + 1]!).toBeLessThanOrEqual(5.01)
        bankChecked++
      }
    }
    expect(rimChecked).toBeGreaterThan(0)
    expect(bankChecked).toBeGreaterThan(0)
  })

  it('produces no cracks on terraced terrain with hills enabled', () => {
    const height = (x: number, z: number) => {
      if (x >= 5 && x < 11 && z >= 3 && z < 7) return x < 8 ? 6 : 7
      if (z >= 7 && x + z < 16) return 6 + (x + z < 11 ? 1 : 0)
      return 5
    }
    const f = buildHillField({
      sizeX: 32,
      sizeZ: 32,
      isWater: () => false,
      params: { ...HILL_PARAMS, scale: 0.06, coverage: 0.85, seed: 11 },
    })
    const inp = chunk(0, (x, y, z) => (y < height(x, z) ? GRASS : 0), land0)
    inp.hills = sliceHillField(f, 0, 0, 16, 16, HILL_SLICE_PAD)
    const m = meshLand(inp).opaque
    expect(m.position.length).toBeGreaterThan(0)
    expect(openEdges(m, height, true)).toEqual([])
    // (a normal that is not a number fails both bounds)
    for (let v = 0; v < m.position.length / 3; v++) {
      const ny = m.normal[v * 3 + 1]!
      expect(ny).toBeGreaterThanOrEqual(-1.001)
      expect(ny).toBeLessThanOrEqual(1.001)
    }
  })
})
