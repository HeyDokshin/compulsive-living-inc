import { STONE_RELIEF } from '../../../src/plugins/boulders/stone'
import { describe, expect, it } from 'vitest'
import { emptyGround } from '../../../src/plugins/boulders/ground'
import { placeBoulders } from '../../../src/plugins/boulders/place'
import { type BoulderRules, type Ground } from '../../../src/plugins/boulders/sites'
import { icosphere, rockShape } from '../../../src/plugins/boulders/rockShape'
import { layOf } from './islands'

const rules: Partial<BoulderRules> = {
  raisedBank: 0.6,
  shore: 0.4,
  beach: 0.1,
  rocky: 0,
  size: 1.1,
  shoreScale: 0.8,
  beachScale: 0.4,
  overhang: 0.22,
  sizeJitter: 0.3,
  companion: 0.3,
  clusterScale: 0.12,
  clustering: 0.7,
}

/** 48 × 48: sea on the west (x < 12, surface 9), a beach, a lawn, a raised plateau, and a 3-high cliff block in the east. */
function island(): Ground {
  const sizeX = 48
  const sizeZ = 48
  const g = emptyGround(sizeX, sizeZ)
  for (let z = 0; z < sizeZ; z++)
    for (let x = 0; x < sizeX; x++) {
      const i = x + z * sizeX
      if (x < 12) {
        g.land[i] = 6
        g.water[i] = 9
      } else {
        g.land[i] = z < 16 ? 10 : 9 // north: a raised bank one block over the sea
        if (x < 15 && z >= 32) g.sand[i] = 1 // south: a beach
        if (x >= 36 && z >= 20 && z < 28) g.land[i] = 12 // a cliff block, 3 high
      }
    }
  return g
}

describe('boulders', () => {
  const g = island()
  const rocks = placeBoulders(g, layOf(42, rules))
  const col = (x: number, z: number) => Math.floor(x) + Math.floor(z) * g.sizeX

  it('lines the banks and the cliffs, never the open lawn', () => {
    expect(rocks.length).toBeGreaterThan(20)
    for (const r of rocks) {
      const i = col(r.x, r.z)
      const inWater = g.water[i]! > 0
      // at the foot of the cliff block (x ≥ 36, 20 ≤ z < 28): around its outline
      const nearCliff = r.x > 34.5 && r.z > 18.5 && r.z < 29.5 && !(r.x > 37.5 && r.z > 21.5 && r.z < 26.5)
      expect(inWater || nearCliff || Math.abs(r.x - 12) < 1).toBe(true)
    }
  })

  it('makes raised banks rockier than beaches', () => {
    const north = rocks.filter((r) => r.x < 13 && r.z < 16 && r.size > 0.6).length / 16
    const south = rocks.filter((r) => r.x < 13 && r.z >= 32).length / 16
    expect(north).toBeGreaterThan(south)
    // beach pebbles are small
    const pebbles = rocks.filter((r) => r.x < 13 && r.z >= 33)
    expect(pebbles.length).toBeGreaterThan(0)
    expect(Math.max(...pebbles.map((r) => r.size))).toBeLessThan(0.75)
  })

  it('never reaches far over ground one walks on', () => {
    let cliff = 0
    for (const r of rocks) {
      if (r.x > 30) cliff++
      for (let z = Math.floor(r.z - 1); z <= r.z + 1; z++)
        for (let x = Math.floor(r.x - 1); x <= r.x + 1; x++) {
          const i = x + z * g.sizeX
          // (a big stone under a cliff takes its own cell)
          if (r.bars && x === Math.floor(r.x) && z === Math.floor(r.z)) continue
          if (x < 0 || z < 0 || x >= g.sizeX || z >= g.sizeZ || g.water[i]! > 0 || g.land[i]! >= 12) continue
          const gap = Math.hypot(Math.max(0, x - r.x, r.x - x - 1), Math.max(0, z - r.z, r.z - z - 1))
          // (the lesser ones of a cliff's group, in nobody's way, may lie further over)
          expect(r.size / 2 - gap).toBeLessThanOrEqual((!r.bars && r.x > 30 ? 0.5 : rules.overhang!) + 1e-5)
        }
    }
    expect(cliff).toBeGreaterThan(4) // the cliffs keep theirs
  })

  it('gives the same rocks for the same world and seed, others for another seed', () => {
    expect(placeBoulders(island(), layOf(42, rules))).toEqual(rocks)
    expect(placeBoulders(island(), layOf(43, rules))).not.toEqual(rocks)
  })

  it('moves only the rocks next to an edit', () => {
    const edited = island()
    edited.blocked[col(12, 40)] = 1 // something stands on the beach now
    const after = placeBoulders(edited, layOf(42, rules))
    const far = (list: typeof rocks) => list.filter((r) => Math.hypot(r.x - 12.5, r.z - 40.5) > 6)
    expect(far(after)).toEqual(far(rocks))
  })

  it('keeps clear of cells where something stands', () => {
    const g2 = island()
    for (let z = 0; z < 48; z++) g2.blocked[col(12, z)] = 1
    for (const r of placeBoulders(g2, layOf(42, rules))) expect(Math.abs(r.x - 12.5) < 0.2 && r.z < 48).toBe(false)
  })
})

describe('rock shapes', () => {
  const style = { detail: 2, lumps: 0.45, chips: 7, squat: 0.95 }

  it('subdivides a closed sphere', () => {
    const s = icosphere(2)
    expect(s.index.length / 3).toBe(320)
    // every edge is shared by two triangles: no holes
    const edges = new Map<string, number>()
    for (let t = 0; t < s.index.length; t += 3)
      for (let e = 0; e < 3; e++) {
        const a = s.index[t + e]!
        const b = s.index[t + ((e + 1) % 3)]!
        const k = a < b ? `${a},${b}` : `${b},${a}`
        edges.set(k, (edges.get(k) ?? 0) + 1)
      }
    for (const c of edges.values()) expect(c).toBe(2)
  })

  it('makes a stone about a block across, resting on the ground, the same every time', () => {
    const m = rockShape(3, style)
    let minY = Infinity
    let maxY = -Infinity
    let span = 0
    for (let v = 0; v < m.position.length; v += 3) {
      minY = Math.min(minY, m.position[v + 1]!)
      maxY = Math.max(maxY, m.position[v + 1]!)
      span = Math.max(span, Math.abs(m.position[v]!), Math.abs(m.position[v + 2]!))
    }
    expect(minY).toBeCloseTo(0, 5)
    expect(span).toBeCloseTo(0.5, 5)
    expect(maxY).toBeGreaterThan(0.3)
    expect(maxY).toBeLessThan(1.2)
    for (let v = 0; v < m.normal.length; v += 3) expect(Math.hypot(m.normal[v]!, m.normal[v + 1]!, m.normal[v + 2]!)).toBeCloseTo(1, 4)
    for (const s of m.shade) expect(s >= 0 && s <= 1).toBe(true)
    expect([...rockShape(3, style).position]).toEqual([...m.position])
    expect([...rockShape(4, style).position]).not.toEqual([...m.position])
  })
})

describe('the relief of boulders', () => {
  it('is worked out at every pixel: a derivative of the height comes in squares of 2 × 2', () => {
    expect(STONE_RELIEF).not.toMatch(/dFd[xy]\(\s*(rockHeight|stoneHeight)/)
    expect(STONE_RELIEF).toContain('stoneHeight(vRockPos + dFdx(vRockPos))')
  })
})
