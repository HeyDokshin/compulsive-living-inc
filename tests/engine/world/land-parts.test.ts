/** The parts the land mesher is made of: the chunk's grid, the materials at a point, the shore and how wet the ground is. */
import { describe, expect, it } from 'vitest'
import { landGrid } from '../../../src/engine/world/land/landGrid'
import { landMaterials } from '../../../src/engine/world/land/landMaterials'
import { DRY, LAND_PAD, SHORE_FILL, type LandInput } from '../../../src/engine/world/land/landParams'
import { landShore } from '../../../src/engine/world/land/landShore'
import { landSide } from '../../../src/engine/world/land/landSide'
import { GRASS, land0, landChunk, SAND, table as fixtures, WATER } from './landFixtures'

const H = 8

const chunk = (block: (x: number, y: number, z: number) => number, more: Partial<LandInput['land']> = {}) => landChunk(H, 0, block, { ...land0, ...more })

// grass west of x 8, sand east of it, up to y 3; a pond two deep in the grass, a dug hole in the sand
const world = (x: number, y: number, z: number) => {
  if (x >= 2 && x < 6 && z >= 2 && z < 6 && y >= 2 && y <= 3) return WATER
  if (x === 12 && z === 12 && y === 3) return 0
  return y <= 3 ? (x < 8 ? GRASS : SAND) : 0
}

describe('the grid of a chunk', () => {
  const g = landGrid(chunk(world))

  it('tells ground from water and air, out to the padding', () => {
    expect(g.at(0, 3, 0)).toBe(GRASS)
    expect(g.solid(0, 3, 0)).toBe(true)
    expect(g.solid(0, 4, 0)).toBe(false)
    expect(g.liquid(3, 3, 3)).toBe(true)
    expect(g.solid(3, 3, 3)).toBe(false)
    expect(g.solid(-LAND_PAD, 3, 16 + LAND_PAD - 1)).toBe(true)
    expect(g.liquid(3, -1, 3)).toBe(false)
  })

  it('knows a dug hole from open ground', () => {
    expect(g.shut(12, 3, 12, 1, 0)).toBe(true)
    expect(g.shut(12, 3, 12, 0, 1)).toBe(true)
    expect(g.shut(12, 4, 12, 1, 0)).toBe(false)
  })
})

describe('the materials of the ground at a point', () => {
  it('is one material far from a border', () => {
    const input = chunk(world)
    const { pair, material } = landMaterials(landGrid(input), input)
    material(12.5, 0, 4.5)
    expect(pair).toEqual({ lo: SAND, hi: SAND, t: 0.5 })
    material(1.5, 0, 12.5)
    expect(pair).toEqual({ lo: GRASS, hi: GRASS, t: 0.5 })
  })

  it('is both at a border, the nearer one having the larger share', () => {
    const input = chunk(world)
    const { pair, material } = landMaterials(landGrid(input), input)
    material(8, 0, 10.5)
    expect([pair.lo, pair.hi]).toEqual([GRASS, SAND])
    expect(pair.t).toBeGreaterThan(0.3)
    expect(pair.t).toBeLessThan(0.7)
    material(7.2, 0, 10.5)
    const west = pair.t
    material(8.8, 0, 10.5)
    expect(west).toBeLessThan(0.5)
    expect(pair.t).toBeGreaterThan(0.5)
  })

  it('paving keeps to its cells: no wandering border, the same share at the same distance', () => {
    const paved = chunk((x, y) => (y > 3 ? 0 : x >= 6 && x < 8 ? SAND : GRASS), { edgeWarp: 0.5 })
    const input = { ...paved, table: { ...paved.table, laid: new Float32Array([0, 0, 0, 1]) } }
    const { pair, material } = landMaterials(landGrid(input), input)
    for (let z = 1.1; z < 15; z += 0.73) {
      material(6, 3, z)
      expect(pair).toEqual({ lo: GRASS, hi: SAND, t: 0.5 })
      material(8.2, 3, z)
      const out = pair.t
      material(7.8, 3, z)
      expect(out).toBeLessThan(0.5)
      expect(pair.t).toBeCloseTo(1 - out, 5)
    }
    // whole in its middle, gone a block off
    material(7, 3, 5.5)
    expect(pair.t).toBe(1)
    material(9.4, 3, 5.5)
    expect(pair.t).toBeLessThan(0.05)
  })

  it('boards laid over the ground say nothing of it: what lies round them runs on underneath', () => {
    const BOARDS = 4
    const table = {
      ...fixtures,
      kind: new Uint8Array([0, 1, 2, 1, 1]),
      liquid: new Uint8Array(5),
      laid: new Float32Array([0, 0, 0, 0, 1]),
      decking: new Uint8Array([0, 0, 0, 0, 1]),
    }
    const land = (deck: boolean) => ({
      ...chunk((x, y, z) => (y > 3 ? 0 : deck && y === 3 && z >= 6 && z < 9 ? BOARDS : x < 8 ? GRASS : SAND), { edgeWarp: 0.5 }),
      table,
    })
    const a = land(false)
    const b = land(true)
    const bare = landMaterials(landGrid(a), a)
    const under = landMaterials(landGrid(b), b)
    for (let x = 1.2; x < 15; x += 0.61)
      for (let z = 4.1; z < 11; z += 0.43) {
        bare.material(x, 3, z)
        under.material(x, 3, z)
        expect(under.pair).toEqual(bare.pair)
      }
  })

  it('far in under a wide floor of boards lies the block below them', () => {
    const table = { ...fixtures, kind: new Uint8Array([0, 1, 2, 1, 1]), liquid: new Uint8Array(5), decking: new Uint8Array([0, 0, 0, 0, 1]) }
    const input = { ...chunk((_x, y) => (y > 3 ? 0 : y === 3 ? 4 : SAND)), table }
    const { pair, material } = landMaterials(landGrid(input), input)
    material(8.5, 3, 8.5)
    expect([pair.lo, pair.hi]).toEqual([SAND, SAND])
  })

  it('boards over water: the water is drawn on under them', () => {
    const table = { ...fixtures, kind: new Uint8Array([0, 1, 2, 1, 1]), liquid: new Uint8Array([0, 0, 1, 0, 0]), decking: new Uint8Array([0, 0, 0, 0, 1]) }
    const grid = landGrid({ ...chunk((x, y) => (y > 3 ? 0 : x < 4 ? SAND : y === 3 && x < 8 ? 4 : WATER)), table })
    for (let x = 4; x < 12; x++) expect(grid.liquid(x, 3, 8), `${x}`).toBe(true)
    expect(grid.solid(3, 3, 8)).toBe(true)
  })

  it('says the same every time it is asked', () => {
    const input = chunk(world, { edgeWarp: 0.5 })
    const a = landMaterials(landGrid(input), input)
    const b = landMaterials(landGrid(input), input)
    for (let x = 6.1; x < 10; x += 0.37) {
      a.material(x, 0, 9.3)
      b.material(x, 0, 9.3)
      b.material(x, 0, 9.3)
      expect(a.pair).toEqual(b.pair)
    }
  })
})

describe('the shore and the wet ground', () => {
  const input = chunk(world, { shoreWarp: 0.3 })
  const grid = landGrid(input)
  const { soft, softAt, wet, wetAt } = landShore(grid, landSide(grid, input), input, 0, 3)

  it('faces the water from the land beside it, and has nothing to say inland', () => {
    softAt(1.5, 4)
    expect(soft.nx).toBeGreaterThan(0.3)
    expect(Math.abs(soft.nz)).toBeLessThan(0.2)
    softAt(12.5, 6.5)
    expect(soft).toEqual({ nx: 0, nz: 0, dx: 0, dz: 0 })
  })

  it('draws a shore off its cells no further than it may', () => {
    for (let z = 1; z < 7; z += 0.4) {
      softAt(6.2, z)
      expect(Math.hypot(soft.dx, soft.dz)).toBeLessThanOrEqual(input.land.shoreWarp! * SHORE_FILL + 1e-9)
    }
  })

  it('knows how deep a point is under the water, and how near the water is to dry ground', () => {
    wetAt(4, 2, 4)
    expect(wet.under).toBeGreaterThan(1.5)
    expect(wet.near).toBe(0.5)
    wetAt(1.5, 4, 4)
    expect(wet.under).toBeLessThanOrEqual(0)
    expect(wet.near).toBeGreaterThan(0)
    wetAt(12.5, 4, 6.5)
    expect(wet).toEqual({ under: -DRY, near: 0 })
  })
})

describe('the land between water and a dry pit', () => {
  // water at x 6, a dry pit at x 8, a wall between them
  const input = chunk((x, y) => (y === 3 && x === 6 ? WATER : y === 3 && x === 8 ? 0 : y <= 3 ? SAND : 0))
  const { hasOpen, sideAt } = landSide(landGrid(input), input)

  it('is the side of the nearer one, half and half in the middle', () => {
    expect(sideAt(3, 6.5, 8)).toBe(1)
    expect(sideAt(3, 7, 8)).toBe(1)
    expect(sideAt(3, 7.5, 8)).toBeCloseTo(0.5)
    expect(sideAt(3, 8, 8)).toBe(0)
    expect(sideAt(3, 8.5, 8)).toBe(0)
  })

  it('is all the water’s where nothing is open', () => {
    expect(hasOpen(3)).toBe(true)
    expect(hasOpen(2)).toBe(false)
    expect(sideAt(2, 7.5, 8)).toBe(1)
    expect(sideAt(3, 2.5, 8)).toBe(1)
  })
})
