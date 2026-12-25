import { describe, expect, it } from 'vitest'
import { LAND_PAD } from '../../../src/engine/world/land/landParams'
import { HILL_PARAMS } from './landFixtures'
import { buildHillField, HILL_SLICE_PAD, sampleHill, sampleHillAndGrad, sliceHillField } from '../../../src/engine/world/land/hills'

const params = HILL_PARAMS

describe('small hills field', () => {
  it('stays within [0, height] and rises meaningfully on open land', () => {
    const field = buildHillField({
      sizeX: 64,
      sizeZ: 64,
      isWater: () => false,
      params,
    })
    let maxH = 0
    for (let i = 0; i < field.heights.length; i++) {
      const h = field.heights[i]!
      expect(h).toBeGreaterThanOrEqual(0)
      expect(h).toBeLessThanOrEqual(params.height + 1e-6)
      if (h > maxH) maxH = h
    }
    expect(maxH).toBeGreaterThan(params.height * 0.45)

    // Sampled cubic B-spline stays strictly within [0, height]
    let maxSample = 0
    for (let z = 0; z <= 64; z += 0.5) {
      for (let x = 0; x <= 64; x += 0.5) {
        const s = sampleHill(field, x, z)
        expect(s).toBeGreaterThanOrEqual(0)
        expect(s).toBeLessThanOrEqual(params.height + 1e-6)
        if (s > maxSample) maxSample = s
      }
    }
    expect(maxSample).toBeGreaterThan(params.height * 0.4)
  })

  it('returns exact 0 height and gradient on water cells, shorelines, and world borders', () => {
    const isWater = (x: number, z: number) => x < 12 || z < 8 || Math.hypot(x - 32, z - 32) < 6
    const field = buildHillField({ sizeX: 64, sizeZ: 64, isWater, params })
    const g = { h: 0, gx: 0, gz: 0 }
    for (let z = 0; z <= 64; z++) {
      for (let x = 0; x <= 64; x++) {
        if (x === 0 || z === 0 || x === 64 || z === 64 || isWater(x, z)) {
          sampleHillAndGrad(field, x, z, g)
          expect(g.h, `border/water at ${x},${z}`).toBe(0)
          expect(g.gx, `grad x at ${x},${z}`).toBe(0)
          expect(g.gz, `grad z at ${x},${z}`).toBe(0)
        }
      }
    }
    // Check inside water cells' midpoints too
    for (let z = 27; z <= 37; z++) {
      for (let x = 27; x <= 37; x++) {
        if (!isWater(x, z)) continue
        sampleHillAndGrad(field, x + 0.5, z + 0.5, g)
        expect(g.h).toBe(0)
        expect(g.gx).toBe(0)
        expect(g.gz).toBe(0)
      }
    }
  })

  it('flattens strictly inside building pads and rises smoothly outside the apron', () => {
    const pad = { x0: 26, z0: 26, x1: 34, z1: 34 }
    const field = buildHillField({
      sizeX: 64,
      sizeZ: 64,
      isWater: () => false,
      pads: [pad],
      params: { ...params, coverage: 1 },
    })
    const g = { h: 0, gx: 0, gz: 0 }
    for (let z = pad.z0; z <= pad.z1; z += 0.5) {
      for (let x = pad.x0; x <= pad.x1; x += 0.5) {
        sampleHillAndGrad(field, x, z, g)
        expect(g.h, `pad ${x},${z}`).toBe(0)
        expect(g.gx, `pad gx ${x},${z}`).toBe(0)
        expect(g.gz, `pad gz ${x},${z}`).toBe(0)
      }
    }
    // Outside the margin + apron there is positive hill relief
    let outerMax = 0
    for (let z = 14; z <= 50; z++) {
      for (let x = 14; x <= 50; x++) {
        if (x >= pad.x0 - 5 && x <= pad.x1 + 5 && z >= pad.z0 - 5 && z <= pad.z1 + 5) continue
        outerMax = Math.max(outerMax, sampleHill(field, x, z))
      }
    }
    expect(outerMax).toBeGreaterThan(0.1)
  })

  it('is C1-smooth across integer cell boundaries with analytical gradient matching finite differences', () => {
    const field = buildHillField({
      sizeX: 48,
      sizeZ: 48,
      isWater: () => false,
      params: { ...params, coverage: 0.9 },
    })
    const eps = 1e-3
    const g = { h: 0, gx: 0, gz: 0 }
    for (const [x, z] of [
      [20, 20],
      [20.0, 24.5],
      [23.5, 22.0],
      [25.73, 28.41],
      [16.0, 16.0],
    ] as const) {
      sampleHillAndGrad(field, x, z, g)
      const fx = (sampleHill(field, x + eps, z) - sampleHill(field, x - eps, z)) / (2 * eps)
      const fz = (sampleHill(field, x, z + eps) - sampleHill(field, x, z - eps)) / (2 * eps)
      expect(g.gx).toBeCloseTo(fx, 3)
      expect(g.gz).toBeCloseTo(fz, 3)
    }
    // Continuity right across x = 24
    const left = { h: 0, gx: 0, gz: 0 }
    const right = { h: 0, gx: 0, gz: 0 }
    sampleHillAndGrad(field, 24 - 1e-4, 24.3, left)
    sampleHillAndGrad(field, 24 + 1e-4, 24.3, right)
    expect(left.h).toBeCloseTo(right.h, 4)
    expect(left.gx).toBeCloseTo(right.gx, 3)
    expect(left.gz).toBeCloseTo(right.gz, 3)
  })

  it('is deterministic per seed and varies between seeds', () => {
    const a = buildHillField({ sizeX: 48, sizeZ: 48, isWater: () => false, params })
    const b = buildHillField({ sizeX: 48, sizeZ: 48, isWater: () => false, params })
    const c = buildHillField({ sizeX: 48, sizeZ: 48, isWater: () => false, params: { ...params, seed: 99 } })
    expect(Array.from(a.heights)).toEqual(Array.from(b.heights))
    expect(Array.from(a.heights)).not.toEqual(Array.from(c.heights))
  })

  it('slices identically to the full field including chunk borders', () => {
    const field = buildHillField({ sizeX: 64, sizeZ: 64, isWater: () => false, params: { ...params, coverage: 0.9 } })
    const s0 = sliceHillField(field, 0, 0, 16, 16, HILL_SLICE_PAD)
    const s1 = sliceHillField(field, 1, 0, 16, 16, HILL_SLICE_PAD)
    const ga = { h: 0, gx: 0, gz: 0 }
    const gb = { h: 0, gx: 0, gz: 0 }
    const gf = { h: 0, gx: 0, gz: 0 }
    for (let z = 0; z <= 16; z += 0.5) {
      sampleHillAndGrad(s0, 16, z, ga)
      sampleHillAndGrad(s1, 16, z, gb)
      sampleHillAndGrad(field, 16, z, gf)
      expect(ga.h).toBeCloseTo(gf.h, 6)
      expect(gb.h).toBeCloseTo(gf.h, 6)
      expect(ga.gx).toBeCloseTo(gf.gx, 6)
      expect(gb.gx).toBeCloseTo(gf.gx, 6)
      expect(ga.gz).toBeCloseTo(gf.gz, 6)
      expect(gb.gz).toBeCloseTo(gf.gz, 6)
    }
    // Also check chunk padding border reached by the land mesher
    for (const x of [16 - LAND_PAD, 16 + LAND_PAD]) {
      sampleHillAndGrad(s0, x, 8.25, ga)
      sampleHillAndGrad(s1, x, 8.25, gb)
      sampleHillAndGrad(field, x, 8.25, gf)
      expect(ga.h).toBeCloseTo(gf.h, 6)
      expect(gb.h).toBeCloseTo(gf.h, 6)
    }
  })

  it('reaches true 1/3 terrace peaks (>= 0.52) with rich coverage across 10 seeds', () => {
    const isWater = (x: number, z: number) => Math.hypot(x - 64, z - 64) > 46
    for (let seed = 1; seed <= 10; seed++) {
      const field = buildHillField({
        sizeX: 128,
        sizeZ: 128,
        isWater,
        params: { ...params, seed },
      })
      let maxH = 0
      let land = 0
      let above03 = 0
      for (let z = 0; z < 128; z++) {
        for (let x = 0; x < 128; x++) {
          if (isWater(x, z)) continue
          land++
          const h = sampleHill(field, x + 0.5, z + 0.5)
          if (h > maxH) maxH = h
          if (h > 0.3) above03++
        }
      }
      expect(maxH, `seed ${seed} peak`).toBeGreaterThanOrEqual(0.52)
      expect(maxH, `seed ${seed} cap`).toBeLessThanOrEqual(params.height + 1e-5)
      expect(above03 / land, `seed ${seed} >0.3 share`).toBeGreaterThanOrEqual(0.08)
    }
  })

  it('supports compact margin/apron pads for bridges and decks', () => {
    const deckPad = { x0: 30, z0: 30, x1: 34, z1: 32, margin: 1.0, apron: 2.2 }
    const bldgPad = { x0: 30, z0: 30, x1: 34, z1: 32 }
    const deckField = buildHillField({ sizeX: 64, sizeZ: 64, isWater: () => false, pads: [deckPad], params: { ...params, coverage: 1 } })
    const bldgField = buildHillField({ sizeX: 64, sizeZ: 64, isWater: () => false, pads: [bldgPad], params: { ...params, coverage: 1 } })
    for (let z = deckPad.z0; z <= deckPad.z1; z += 0.5) {
      for (let x = deckPad.x0; x <= deckPad.x1; x += 0.5) {
        expect(sampleHill(deckField, x, z), `deck ${x},${z}`).toBe(0)
      }
    }
    // Just outside the deck's compact apron the ground rises earlier than around a wide building pad.
    let deckSum = 0
    let bldgSum = 0
    for (let x = 26; x <= 38; x += 0.5) {
      deckSum += sampleHill(deckField, x, 35.5)
      bldgSum += sampleHill(bldgField, x, 35.5)
    }
    expect(deckSum).toBeGreaterThan(bldgSum)
  })

  it('changes only beside a cell that turns to water, not across the island', () => {
    const sea = (x: number, z: number) => Math.hypot(x - 48, z - 48) > 40
    const cell = [70, 30] as const // on the coast side of a slope
    const before = buildHillField({ sizeX: 96, sizeZ: 96, isWater: sea, params })
    const after = buildHillField({ sizeX: 96, sizeZ: 96, isWater: (x, z) => sea(x, z) || (x === cell[0] && z === cell[1]), params })
    // the water's own flat rim, and at most the one hill that stood there
    const reach = 6 + 1.28 * 1.26 * 16
    let moved = 0
    for (let z = 0; z <= 96; z++)
      for (let x = 0; x <= 96; x++) {
        const i = x + z * 97
        if (before.heights[i] === after.heights[i]) continue
        moved++
        expect(Math.hypot(x - cell[0], z - cell[1]), `${x},${z}`).toBeLessThan(reach)
      }
    expect(moved).toBeGreaterThan(0)
  })
})
