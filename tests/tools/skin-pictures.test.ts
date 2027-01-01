/** Characters' pictures made whole: no black ground to bleed in, painted eyes taken off. */
import { describe, expect, it } from 'vitest'
import { facingDown, fillGaps, layFlat, lift, paintOver, placesOf, repaint, unmix } from '../../tools/models/texels.mjs'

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

  it('tells what faces down from what lies beside it: a chin that took the colour of the collar, and the collar', () => {
    const normals = Float32Array.from([0, -0.9, 0.4, 0, -0.3, 0.95, 0, 1, 0, NaN, NaN, NaN])
    const places = Float32Array.from([1, 1.06, 0.1, 2, 1.06, 0.1, 3, 1.06, 0.1, NaN, NaN, NaN])
    const down = facingDown(places, normals)
    expect([...down.slice(0, 3)]).toEqual([...places.slice(0, 3)])
    expect([...down.slice(3)].every(Number.isNaN)).toBe(true)
    expect(places[3]).toBe(2)
  })

  it('brightens the nearly black only where it is asked to: the paws, not the stripe', () => {
    // the middle of the paw, its edge, the stripe on the head
    const places = Float32Array.from([0.8, 1, 0, 0.71, 1, 0, 0.1, 1.6, 0.2, NaN, NaN, NaN])
    const data = new Uint8ClampedArray(16).fill(40)
    lift({ size: 2, data }, places, 0.075, [], [{ x: 0.8, y: 1, z: 0, rx: 0.1, ry: 0.1, rz: 0.1 }])
    expect(data[0]).toBeGreaterThan(70)
    expect(data[4]).toBeGreaterThan(40)
    expect(data[4]).toBeLessThan(60)
    expect(data[8]).toBe(40)
  })

  it('a crumb of a triangle laid across the picture takes nothing from the skin that lies there, whichever comes first', () => {
    const crumb = [0.9, 0.9, -1, 0.901, 0.9, -1, 0.9, 0.901, -1]
    const both = { ...half, position: [...half.position, ...crumb], uv: [...half.uv, 0, 0, 1, 0, 0, 1], index: [...half.index, 4, 5, 6] }
    const [there, own] = [(16 * SIZE + 8) * 3, (4 * SIZE + 20) * 3]
    for (const index of [both.index, [4, 5, 6, ...half.index]]) {
      const places = placesOf({ ...both, index }, SIZE)
      expect(places[there]).toBeCloseTo(-1 + 8.5 / 16)
      expect(places[own]).toBeCloseTo(0.9, 2)
    }
  })

  it('and which way it faces there, or whatever else its corners have', () => {
    const facing = placesOf(half, SIZE, [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1])
    expect([...facing.slice((16 * SIZE + 8) * 3, (16 * SIZE + 8) * 3 + 3)]).toEqual([0, 0, 1])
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

  it('marks side by side are one: neither takes the colours of what the other paints over', () => {
    const places = placesOf(half, SIZE)
    const picture = red(places)
    const line = [6, 7, 8, 9, 10, 11].map((x) => (16 * SIZE + x) * 4)
    for (const at of line) picture.data[at] = 0
    const marks = [-0.58, -0.36].map((x) => ({ x, y: 0.48, rx: 0.14, ry: 0.1 }))
    paintOver(picture, places, marks, null)
    expect(Math.min(...line.map((at) => picture.data[at]!))).toBeGreaterThan(195)
  })

  it('a spot with a depth is painted over there only, also behind', () => {
    const behind = { ...half, position: half.position.map((v, i) => (i % 3 === 2 ? -v : v)) }
    const places = placesOf(behind, SIZE)
    const spot = (z: number) => {
      const picture = red(places)
      const at = (16 * SIZE + 8) * 4
      picture.data[at] = 0
      paintOver(picture, places, [{ x: -0.47, y: 0.48, z, rx: 0.15, ry: 0.15, rz: 0.15 }], null)
      return picture.data[at]
    }
    expect(spot(-1)).toBeGreaterThan(195)
    expect(spot(-0.5)).toBe(0)
  })

  it('two paints run into each other are told apart: a smear goes to the first, the second and the shading of both stay', () => {
    const places = placesOf(half, SIZE)
    const picture = red(places)
    const texel = (x: number, y: number) => (y * SIZE + x) * 4
    const [smear, shaded, cream, outside] = [texel(8, 16), texel(9, 16), texel(8, 17), texel(8, 2)]
    const paint = (at: number, ...rgb: number[]) => picture.data.set(rgb, at)
    paint(smear, 215, 120, 115)
    paint(shaded, 150, 20, 20)
    paint(cream, 220, 216, 206)
    paint(outside, 215, 120, 115)
    unmix(picture, places, { first: [190, 30, 35], second: [240, 236, 226], x: -0.47, y: 0.48, z: 1, rx: 0.2, ry: 0.2, rz: 0.2 })
    const rgb = (at: number) => [...picture.data.slice(at, at + 3)]
    // (red again, as bright as it was against the mix)
    expect(rgb(smear)[0]! - rgb(smear)[1]!).toBeGreaterThan(140)
    expect(rgb(shaded)).toEqual([150, 20, 20])
    expect(rgb(cream)).toEqual([220, 216, 206])
    expect(rgb(outside)).toEqual([215, 120, 115])
  })

  it.each([
    ['a red and the same in the shade', [200, 20, 20], [100, 10, 10]],
    ['a red and nearly the same', [200, 20, 20], [202, 21, 22]],
    ['white and grey', [240, 240, 240], [90, 90, 90]],
  ])('two paints of one hue cannot be told apart, and it says so: %s', (_, first, second) => {
    const places = placesOf(half, SIZE)
    const picture = red(places)
    const was = [...picture.data]
    for (const tell of [unmix, repaint])
      expect(() => tell(picture, places, { first, second, x: -0.47, y: 0.48, z: 1, rx: 0.2, ry: 0.2, rz: 0.2 }), tell.name).toThrow(/one hue/)
    expect([...picture.data]).toEqual(was)
  })

  it('one paint is turned into another with its shading, a half smear too, and other paints beside it stay', () => {
    const places = placesOf(half, SIZE)
    const picture = red(places)
    const texel = (x: number, y: number) => (y * SIZE + x) * 4
    const [orange, shaded, smear, brown, teal, outside] = [texel(8, 16), texel(9, 16), texel(8, 17), texel(9, 17), texel(7, 16), texel(8, 2)]
    const paint = (at: number, ...rgb: number[]) => picture.data.set(rgb, at)
    paint(orange, 184, 98, 62)
    paint(shaded, 92, 49, 31)
    paint(smear, 154, 92, 59)
    paint(brown, 124, 85, 56)
    paint(teal, 60, 105, 103)
    paint(outside, 184, 98, 62)
    repaint(picture, places, { first: [184, 98, 62], second: [124, 85, 56], x: -0.47, y: 0.48, z: 1, rx: 0.2, ry: 0.2, rz: 0.2 })
    const near = (at: number, ...rgb: number[]) => rgb.forEach((v, k) => expect(Math.abs(picture.data[at + k]! - v), `${rgb}`).toBeLessThan(6))
    near(orange, 124, 85, 56)
    near(shaded, 62, 42, 28)
    near(smear, 124, 85, 56)
    near(brown, 124, 85, 56)
    near(teal, 60, 105, 103)
    near(outside, 184, 98, 62)
  })

  it('what is nearly black is lifted to the floor, in its own order and hue, and the bright is left', () => {
    const places = placesOf(half, SIZE)
    const picture = red(places)
    const texel = (x: number, y: number) => (y * SIZE + x) * 4
    const [black, dark, brown, white, kept] = [texel(8, 6), texel(8, 8), texel(8, 10), texel(8, 12), texel(8, 24)]
    const paint = (at: number, ...rgb: number[]) => picture.data.set(rgb, at)
    paint(black, 0, 0, 0)
    paint(dark, 24, 22, 20)
    paint(brown, 40, 28, 20)
    paint(white, 240, 238, 230)
    paint(kept, 10, 10, 10)
    lift(picture, places, 0.03, [{ x: places[(kept / 4) * 3]!, y: places[(kept / 4) * 3 + 1]!, rx: 0.02, ry: 0.02 }])
    const linear = (v: number) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)
    const light = (at: number) => 0.2126 * linear(picture.data[at]!) + 0.7152 * linear(picture.data[at + 1]!) + 0.0722 * linear(picture.data[at + 2]!)
    expect(light(black)).toBeGreaterThan(0.029)
    expect(light(dark)).toBeGreaterThan(light(black))
    expect(light(brown)).toBeGreaterThan(light(dark))
    expect(light(brown)).toBeLessThan(0.045)
    expect(picture.data[brown]!).toBeGreaterThan(picture.data[brown + 2]! * 1.4)
    expect([...picture.data.slice(white, white + 3)]).toEqual([240, 238, 230])
    expect([...picture.data.slice(kept, kept + 3)]).toEqual([10, 10, 10])
  })
})
