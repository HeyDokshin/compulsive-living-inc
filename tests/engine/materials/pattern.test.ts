/** The noise and the patterns of procedural materials: cells that repeat over the tile, patterns that stay within 0…1. */
import { describe, expect, it } from 'vitest'
import { cellsAt, hash2 } from '../../../src/engine/materials/noise'
import { pattern } from '../../../src/engine/materials/pattern'
import { LAYER_KINDS } from '../../../src/engine/materials/schema'

describe('noise', () => {
  it('hashes whole numbers to [0, 1), the same every time, differently for another seed', () => {
    const seen = new Set<number>()
    for (let i = 0; i < 200; i++) {
      const h = hash2(i, i * 7 - 3, 5)
      expect(h).toBeGreaterThanOrEqual(0)
      expect(h).toBeLessThan(1)
      expect(hash2(i, i * 7 - 3, 5)).toBe(h)
      seen.add(h)
    }
    expect(seen.size).toBeGreaterThan(190)
    expect(hash2(3, 4, 5)).not.toBe(hash2(3, 4, 6))
  })

  it('finds the same cells either side of the tile\u2019s edge', () => {
    const a = { ...cellsAt(0.02, 0.4, 5, 3, 0.8) }
    const b = { ...cellsAt(1.02, 0.4, 5, 3, 0.8) }
    expect(b.f1).toBeCloseTo(a.f1, 10)
    expect(b.f2).toBeCloseTo(a.f2, 10)
    expect(b.id).toBe(a.id)
    expect(a.f1).toBeLessThanOrEqual(a.f2)
  })
})

describe('patterns', () => {
  it('there are patterns to check', () => {
    expect(LAYER_KINDS.length).toBeGreaterThan(0)
  })

  it.each(LAYER_KINDS)('%s stays within 0…1 and is the same every time', (kind) => {
    const a = { kind, scale: 4, octaves: 4, roughness: 0.5, seed: 11, params: {} }
    for (let i = 0; i < 60; i++) {
      const u = (i * 0.137) % 1
      const v = (i * 0.291) % 1
      const p = pattern(a, u, v, 128)
      expect(p).toBeGreaterThanOrEqual(0)
      expect(p).toBeLessThanOrEqual(1)
      expect(pattern(a, u, v, 128)).toBe(p)
    }
  })

  // a step in the height is a line of ink once it is lit
  it.each(['wood', 'herringbone'] as const)('%s has no cliffs from a texel to the next', (kind) => {
    const res = 512
    const a = { kind, scale: 4, octaves: 3, roughness: 0.5, seed: 11, params: {} }
    let steepest = 0
    for (let y = 0; y < res; y += 5)
      for (let x = 0; x < res; x++) steepest = Math.max(steepest, Math.abs(pattern(a, y / res, (x + 1) / res, res) - pattern(a, y / res, x / res, res)))
    expect(steepest).toBeLessThan(0.55)
  })

  it('pebbles come in many sizes, none of them a flat-topped coin', () => {
    const a = { kind: 'pebbles' as const, scale: 6, octaves: 1, roughness: 0.5, seed: 3, params: {} }
    const res = 384
    let stone = 0
    let level = 0
    for (let y = 0; y < res; y += 3)
      for (let x = 0; x < res; x++) {
        const h = pattern(a, x / res, y / res, res)
        if (h <= 0) continue
        stone++
        if (Math.abs(pattern(a, (x + 1) / res, y / res, res) - h) < 1e-4) level++
      }
    expect(stone).toBeGreaterThan(1000)
    expect(level / stone).toBeLessThan(0.1)
  })
})
