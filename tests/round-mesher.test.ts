import { describe, expect, it } from 'vitest'
import { meshChunkRound, type RoundInput } from '../src/engine/world/mesher/roundMesher'

const GRASS = 1
const WATER = 2
const SAND = 3
const table = {
  kind: new Uint8Array([0, 1, 2, 1]),
  tiles: new Float32Array(72),
  liquid: new Uint8Array([0, 0, 1, 0]),
  topColor: new Float32Array([0, 0, 0, 0.4, 0.8, 0.3, 0.5, 0.8, 0.9, 0.9, 0.85, 0.6]),
  sideColor: new Float32Array([0, 0, 0, 0.7, 0.5, 0.3, 0.5, 0.8, 0.9, 0.9, 0.85, 0.6]),
  detailTop: new Int16Array([-1, 0, -1, 2]),
  detailSide: new Int16Array([-1, 1, -1, 2]),
}
const round = { subdiv: 3, smoothAcross: 6, smoothUp: 0, keep: 0.62, ao: 0.4 }
const H = 12
const PAD = 3

/** A chunk of a world given by a block function over world coordinates. */
function chunk(cx: number, block: (x: number, y: number, z: number) => number, r: RoundInput['round'] = round): RoundInput {
  const PX = 16 + PAD * 2
  const vol = new Uint16Array(PX * PX * (H + 2))
  for (let y = 0; y < H; y++)
    for (let z = -PAD; z < 16 + PAD; z++) for (let x = -PAD; x < 16 + PAD; x++) vol[x + PAD + (z + PAD) * PX + (y + 1) * PX * PX] = block(cx * 16 + x, y, z)
  return { vol, sx: 16, sy: H, sz: 16, pad: PAD, table, round: r, origin: [cx * 16, 0] }
}

// ground up to y 4 (stands at 5), a 6×6 plateau one higher across the chunk border at x 16, a single block
const land = (x: number, y: number, z: number) => {
  if (y <= 4) return GRASS
  if (y === 5 && x >= 13 && x < 19 && z >= 5 && z < 11) return GRASS
  if (y === 5 && x === 4 && z === 12) return GRASS
  return 0
}

describe('rounded island', () => {
  const a = meshChunkRound(chunk(0, land)).opaque
  const b = meshChunkRound(chunk(1, land)).opaque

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
    const m = meshChunkRound(chunk(0, dug)).opaque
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
    for (let v = 0; v < a.color.length / 3; v++) {
      if (a.normal[v * 3 + 1]! > 0.95) {
        top++
        expect(a.detail![v]).toBe(0)
        expect(a.color[v * 3 + 1]).toBeGreaterThan(a.color[v * 3]!) // green
      } else if (a.normal[v * 3 + 1]! < 0.5) {
        expect(a.detail![v]).toBe(1)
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
    expect(side).toBeGreaterThan(10)
  })

  it('draws water where it meets air, not inside the bed', () => {
    const pond = (x: number, y: number, z: number) => (y <= 3 ? GRASS : y === 4 && (x < 6 || x > 10 || z < 6 || z > 10) ? GRASS : y === 4 ? WATER : 0)
    const out = meshChunkRound(chunk(0, pond))
    const w = out.transparent
    expect(w.index.length).toBeGreaterThan(0)
    for (let v = 0; v < w.position.length / 3; v++) {
      // the water surface: lowered a little under the brim, never down at the bed
      expect(w.position[v * 3 + 1]).toBeGreaterThan(4.5)
    }
  })

  describe('borders between materials', () => {
    const organic = { ...round, edgeWarp: 0.45, edgeScale: 0.35 }
    // a lawn and a beach, the border a straight line along x = 24 (inside chunk 1)
    const beach = (x: number, y: number) => (y <= 4 ? (x >= 24 ? SAND : GRASS) : 0)
    const m = meshChunkRound(chunk(1, beach, organic)).opaque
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
        if (x > 24.3 && slot === 0) grassOnSand++
        if (x < 23.7 && slot === 2) sandOnGrass++
      }
      // tongues both ways: not a ruler line on the cells
      expect(grassOnSand).toBeGreaterThan(0)
      expect(sandOnGrass).toBeGreaterThan(0)
    })

    it('draws the same borders every time and across chunk borders', () => {
      const again = meshChunkRound(chunk(1, beach, organic)).opaque
      expect([...again.mat2!]).toEqual([...m.mat2!])
      expect([...again.color2!]).toEqual([...m.color2!])
      // chunk 2 shares the border x = 32 with chunk 1: the same pair and share there
      const next = meshChunkRound(chunk(2, beach, organic)).opaque
      const key = (x: number, y: number, z: number) => `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`
      const there = new Map<string, number>()
      for (let v = 0; v < next.position.length / 3; v++) there.set(key(next.position[v * 3]! + 16, next.position[v * 3 + 1]!, next.position[v * 3 + 2]!), v)
      let shared = 0
      for (let v = 0; v < m.position.length / 3; v++) {
        const w = there.get(key(m.position[v * 3]!, m.position[v * 3 + 1]!, m.position[v * 3 + 2]!))
        if (w === undefined) continue
        shared++
        expect(next.detail![w]).toBe(m.detail![v])
        expect(next.mat2![w * 2]).toBe(m.mat2![v * 2])
        expect(next.mat2![w * 2 + 1]).toBeCloseTo(m.mat2![v * 2 + 1]!, 5)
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
  const out = meshChunkRound(chunk(0, pond))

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
})

describe('bevelled terraces', () => {
  // a straight step one block high along x = 8 (world), far from the plateau's corners
  const step = (x: number, y: number) => (y <= 4 || (y === 5 && x < 8) ? GRASS : 0)
  /** Normals' y of the step's vertices (at z ≈ 8) by x, and their colours' green share. */
  const profile = (bevel: number) => {
    const m = meshChunkRound(chunk(0, step, { ...round, bevel })).opaque
    const wall: number[] = []
    const seams: number[] = []
    for (let v = 0; v < m.position.length / 3; v++) {
      const x = m.position[v * 3]!
      const y = m.position[v * 3 + 1]!
      if (Math.abs(m.position[v * 3 + 2]! - 8) > 0.4) continue
      if (Math.abs(x - 8) < 0.05 && y > 5.2 && y < 5.8) wall.push(m.normal[v * 3 + 1]!)
      if (Math.abs(x - 8) > 1.5) seams.push(m.normal[v * 3 + 1]!)
    }
    return { wall: Math.max(...wall), flat: Math.min(...seams) }
  }

  it('turns the wall of a step sideways; flat ground stays flat', () => {
    const soft = profile(0)
    const crisp = profile(0.85)
    expect(soft.wall).toBeGreaterThan(0.5)
    expect(crisp.wall).toBeLessThan(0.35)
    expect(crisp.flat).toBeGreaterThan(0.98)
  })

  it('gives the wall its side colour', () => {
    const m = meshChunkRound(chunk(0, step, { ...round, bevel: 0.85 })).opaque
    for (let v = 0; v < m.position.length / 3; v++) {
      const x = m.position[v * 3]!
      const y = m.position[v * 3 + 1]!
      if (Math.abs(x - 8) > 0.05 || y < 5.2 || y > 5.8) continue
      // side colour (0.7, 0.5, 0.3) rather than top (0.4, 0.8, 0.3): more red than green
      expect(m.color[v * 3]!).toBeGreaterThan(m.color[v * 3 + 1]!)
    }
  })

  it('shades the same across a chunk border (normals see the faces next door)', () => {
    // a step along z = 8 that runs from chunk 0 into chunk 1
    const stepZ = (_x: number, y: number, z: number) => (y <= 4 || (y === 5 && z < 8) ? GRASS : 0)
    const a = meshChunkRound(chunk(0, stepZ, { ...round, bevel: 0.85 })).opaque
    const b = meshChunkRound(chunk(1, stepZ, { ...round, bevel: 0.85 })).opaque
    const at = (m: typeof a, x: number) => {
      let best = -1
      let bestD = Infinity
      for (let v = 0; v < m.position.length / 3; v++) {
        const d = Math.abs(m.position[v * 3]! - x) + Math.abs(m.position[v * 3 + 2]! - 8) + Math.abs(m.position[v * 3 + 1]! - 5.5)
        if (d < bestD) ((bestD = d), (best = v))
      }
      return m.normal[best * 3 + 1]!
    }
    // the last wall vertex of chunk 0 and the first of chunk 1 (local x 15.8 and -0.2 ≈ the same line)
    expect(Math.abs(at(a, 15.83) - at(b, -0.17))).toBeLessThan(0.05)
  })
})
