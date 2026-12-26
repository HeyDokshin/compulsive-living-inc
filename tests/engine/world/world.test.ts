import { describe, expect, it } from 'vitest'
import { VoxelWorld } from '../../../src/engine/world/VoxelWorld'
import { AIR, BlockPalette } from '../../../src/engine/world/BlockPalette'

describe('BlockPalette', () => {
  it('assigns stable numbers with air = 0', () => {
    const p = new BlockPalette()
    expect(p.num(AIR)).toBe(0)
    const a = p.num('core:grass')
    p.num('core:sand')
    expect(p.num('core:grass')).toBe(a)
    const q = new BlockPalette()
    q.load(p.entries())
    expect(q.num('core:sand')).toBe(p.num('core:sand'))
  })
})

describe('VoxelWorld', () => {
  it('gets/sets across chunks and reports the surface', () => {
    const w = new VoxelWorld()
    w.reset(2, 2, 16)
    expect(w.sizeX).toBe(32)
    w.setId(17, 5, 20, 'core:stone')
    expect(w.getId(17, 5, 20)).toBe('core:stone')
    expect(w.get(-1, 0, 0)).toBe(0)
    expect(w.surfaceY(17, 20)).toBe(6)
    expect(w.surfaceY(0, 0)).toBe(0)
  })

  it('marks neighbour chunks dirty for edge blocks only', () => {
    const w = new VoxelWorld()
    w.reset(2, 2, 8)
    w.dirty.clear()
    w.setId(5, 1, 5, 'x:y')
    expect([...w.dirty]).toEqual([0])
    w.dirty.clear()
    w.setId(15, 1, 15, 'x:y')
    expect([...w.dirty].sort()).toEqual([0, 1, 2, 3])
  })

  it('made smaller, waits for no chunk it no longer has (an island from before after the larger one of the title)', () => {
    const w = new VoxelWorld()
    w.reset(10, 10, 8)
    w.reset(8, 8, 8)
    expect(w.dirty.size).toBe(64)
    expect(Math.max(...w.dirty)).toBe(63)
  })

  it('builds a padded volume including neighbour borders', () => {
    const w = new VoxelWorld()
    w.reset(2, 1, 4)
    const n = w.palette.num('x:y')
    w.set(16, 2, 3, n) // first column of chunk 1
    const vol = w.paddedVolume(0)
    const P = 18
    expect(vol[16 + 1 + (3 + 1) * P + (2 + 1) * P * P]).toBe(n)
  })

  it('copies interior rows, neighbour chunk seams, and clamped edges in paddedVolume for pad=1 and pad=3', () => {
    const w = new VoxelWorld()
    w.reset(2, 2, 6)
    for (let y = 0; y < 6; y++) {
      for (let z = 0; z < 32; z++) {
        for (let x = 0; x < 32; x++) {
          if ((x + y + z) % 3 === 0 || x === 0 || x === 31 || z === 15 || z === 16 || x === 15 || x === 16) {
            w.set(x, y, z, ((x * 7 + z * 13 + y) % 12) + 1)
          }
        }
      }
    }
    const clampCoord = (v: number, max: number) => (v < 0 ? 0 : v > max ? max : v)
    for (const pad of [1, 3]) {
      const P = 16 + 2 * pad
      const slice = P * P
      for (let ci = 0; ci < w.chunks.length; ci++) {
        const ch = w.chunks[ci]!
        const vol = w.paddedVolume(ci, undefined, pad)
        expect(vol.length).toBe(P * P * (w.height + 2))
        for (let z = -pad; z < 16 + pad; z++) {
          for (let x = -pad; x < 16 + pad; x++) {
            expect(vol[(z + pad) * P + (x + pad)]).toBe(0)
            expect(vol[(w.height + 1) * slice + (z + pad) * P + (x + pad)]).toBe(0)
            for (let y = 0; y < w.height; y++) {
              const expected = w.get(clampCoord(ch.cx * 16 + x, 31), y, clampCoord(ch.cz * 16 + z, 31))
              expect(vol[(y + 1) * slice + (z + pad) * P + (x + pad)]).toBe(expected)
            }
          }
        }
      }
    }
    // Reusing an output buffer zeroes cells cleared after the first call.
    const reusable = w.paddedVolume(0, undefined, 1)
    w.set(4, 2, 4, 0)
    w.set(16, 2, 4, 0)
    const reused = w.paddedVolume(0, reusable, 1)
    expect(reused).toBe(reusable)
    expect(reused[(2 + 1) * 18 * 18 + (4 + 1) * 18 + (4 + 1)]).toBe(0)
    expect(reused[(2 + 1) * 18 * 18 + (4 + 1) * 18 + (16 + 1)]).toBe(0)
  })
})
