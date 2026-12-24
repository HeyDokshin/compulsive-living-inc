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
})
