/** Characters' pictures made whole: no black ground to bleed in, painted eyes taken off. */
import { describe, expect, it } from 'vitest'
import { fillGaps, layFlat, paintOver, placesOf } from '../../tools/models/texels.mjs'

/** Two triangles over the left half of the picture: a square from x −1…0, y 0…1 of the front. */
const half = {
  position: [-1, 0, 1, 0, 0, 1, 0, 1, 1, -1, 1, 1],
  normal: [],
  uv: [0, 1, 0.5, 1, 0.5, 0, 0, 0],
  joints: [],
  weights: [],
  index: [0, 1, 2, 0, 2, 3],
}
const SIZE = 32
const red = (places: Float32Array) => {
  const data = new Uint8ClampedArray(SIZE * SIZE * 4)
  for (let i = 0; i < SIZE * SIZE; i++) if (!Number.isNaN(places[i * 3]!)) data[i * 4] = 200
  return { size: SIZE, data }
}

describe("characters' pictures", () => {
  it('knows where on the character a texel lies', () => {
    const places = placesOf(half, SIZE)
    expect(places[(16 * SIZE + 8) * 3]).toBeCloseTo(-1 + 8.5 / 16)
    expect(places[(16 * SIZE + 8) * 3 + 1]).toBeCloseTo(1 - 16.5 / 32)
    expect(places[(16 * SIZE + 24) * 3]).toBeNaN()
  })

  it('the free ground takes the colours around it', () => {
    const places = placesOf(half, SIZE)
    const picture = red(places)
    fillGaps(picture, (i) => !Number.isNaN(places[i * 3]!))
    expect(Math.min(...Array.from({ length: SIZE * SIZE }, (_, i) => picture.data[i * 4]!))).toBeGreaterThan(190)
  })

  it('a slope facing into the body is laid flat, others are left', () => {
    const data = Uint8ClampedArray.from([200, 90, 40, 255, 200, 90, 180, 255])
    layFlat({ size: 1, data })
    expect([...data]).toEqual([128, 128, 255, 255, 200, 90, 180, 255])
  })

  it('what is painted in an ellipse goes, and what is around it stays', () => {
    const places = placesOf(half, SIZE)
    const picture = red(places)
    const eye = (16 * SIZE + 8) * 4
    picture.data[eye] = 0
    paintOver(picture, places, [{ x: -0.47, y: 0.48, rx: 0.15, ry: 0.15 }], null)
    expect(picture.data[eye]).toBeGreaterThan(195)
    expect(picture.data[2 * SIZE * 4]).toBe(200)
  })
})
