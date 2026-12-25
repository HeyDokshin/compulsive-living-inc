import { describe, expect, it } from 'vitest'
import { buildNoiseData, LAYER_STEP, NOISE_SIZE } from '../../../src/engine/render/ground/noise'
import { hash12 } from '../../../src/engine/render/snowCover'

describe('the noise texture of the ground', () => {
  it('holds the noise and its slope along x and y, wrapping round the edges', () => {
    const size = 16
    const data = buildNoiseData(size)
    expect(data.length).toBe(size * size * 4)
    expect(NOISE_SIZE).toBe(128)
    for (const [x, y] of [
      [0, 0],
      [7, 11],
      [15, 15],
    ] as const) {
      const o = (y * size + x) * 4
      const xm = (x - 1 + size) % size
      const xp = (x + 1) % size
      const ym = (y - 1 + size) % size
      const yp = (y + 1) % size
      expect(data[o]).toBe(Math.round(hash12(x, y) * 255))
      expect(data[o + 1]).toBe(Math.round((0.5 + 0.5 * (hash12(xp, y) - hash12(xm, y))) * 255))
      expect(data[o + 2]).toBe(Math.round((0.5 + 0.5 * (hash12(x, yp) - hash12(x, ym))) * 255))
      // the layer above, for noise in space
      expect(data[o + 3]).toBe(data[(((y + LAYER_STEP[1]) % size) * size + ((x + LAYER_STEP[0]) % size)) * 4])
    }
  })
})
