import { describe, expect, it } from 'vitest'
import { megabytes, surfaceBytes } from '../../../src/engine/render/gpuMemory'

describe('how much GPU memory a surface takes (an estimate)', () => {
  it('is width × height × bytes a pixel', () => {
    expect(surfaceBytes({ width: 1920, height: 1080, pixelBytes: 4 })).toBe(1920 * 1080 * 4)
    expect(surfaceBytes({ width: 64, height: 21, depth: 64, pixelBytes: 4 })).toBe(64 * 21 * 64 * 4)
  })

  it('adds a third for mipmaps', () => {
    expect(surfaceBytes({ width: 1024, height: 1024, pixelBytes: 4, mipmaps: true })).toBeCloseTo((1024 * 1024 * 4 * 4) / 3, 0)
  })

  it('counts every colour attachment, and the depth buffer', () => {
    const one = surfaceBytes({ width: 100, height: 50, pixelBytes: 8 })
    expect(surfaceBytes({ width: 100, height: 50, pixelBytes: 8, colors: 3 })).toBe(one * 3)
    expect(surfaceBytes({ width: 100, height: 50, pixelBytes: 8, depthBytes: 4 })).toBe(one + 100 * 50 * 4)
  })

  it('counts a multisampled target as its samples plus the picture they are resolved into', () => {
    const plain = 100 * 50 * 8
    // four samples of colour and of depth, and the resolved colour
    expect(surfaceBytes({ width: 100, height: 50, pixelBytes: 8, depthBytes: 4, samples: 4 })).toBe(plain * 4 + plain + 100 * 50 * 4 * 4)
  })

  it('takes nothing for a surface with no size', () => {
    expect(surfaceBytes({ width: 0, height: 720, pixelBytes: 4 })).toBe(0)
  })

  it('rounds megabytes to two places', () => {
    expect(megabytes(1920 * 1080 * 4)).toBe(7.91)
  })
})
