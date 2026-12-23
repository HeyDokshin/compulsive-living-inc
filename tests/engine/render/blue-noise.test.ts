import { describe, expect, it } from 'vitest'
import { blueNoise } from '../../../src/engine/render/blueNoise'

/** Variance of the picture after a 3×3 blur that wraps round the edges: what is left of it at low frequencies. */
function blurredVariance(a: ArrayLike<number>, size: number): number {
  let sum = 0
  let sq = 0
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      let v = 0
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) v += a[((y + dy + size) % size) * size + ((x + dx + size) % size)]!
      v /= 9
      sum += v
      sq += v * v
    }
  const n = size * size
  return sq / n - (sum / n) ** 2
}

function white(size: number): Uint8Array {
  const out = new Uint8Array(size * size)
  let s = 12345
  for (let i = 0; i < out.length; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    out[i] = s >>> 24
  }
  return out
}

describe('blue noise', () => {
  const size = 32
  const noise = blueNoise(size)

  it('has every level equally often', () => {
    const count = Array.from({ length: 256 }, () => 0)
    for (const v of noise) count[v]!++
    expect(noise.length).toBe(size * size)
    expect(Math.min(...count)).toBe((size * size) / 256)
    expect(Math.max(...count)).toBe((size * size) / 256)
  })

  it('has little left at low frequencies, next to white noise, edges included (it tiles)', () => {
    const blue = blurredVariance(noise, size)
    const plain = blurredVariance(white(size), size)
    expect(blue).toBeLessThan(plain * 0.2)
  })

  it('is the same every time, and another with another seed', () => {
    expect(blueNoise(size)).toEqual(noise)
    expect(blueNoise(size, 7)).not.toEqual(noise)
  })

  it('keeps neighbours apart: the brightest tenth has no two pixels side by side', () => {
    const top = (v: number) => v >= 230
    let touching = 0
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        if (!top(noise[y * size + x]!)) continue
        if (top(noise[y * size + ((x + 1) % size)]!)) touching++
        if (top(noise[((y + 1) % size) * size + x]!)) touching++
      }
    expect(touching).toBe(0)
  })
})
