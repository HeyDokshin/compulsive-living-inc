import { describe, expect, it } from 'vitest'
import { firstFrom, within, type Places } from '../../../src/plugins/meadow/close'
import { Config } from '../../../src/plugins/meadow/config'
import { plumeShape, SUNK, tuftShape, turfShape } from '../../../src/plugins/meadow/grass'
import { packGrowth } from '../../../src/plugins/meadow/shader'
import { quiver, TraceField } from '../../../src/plugins/meadow/trace'
import { closeRadius } from '../../../src/plugins/meadow/viewMath'

const top = (s: { position: Float32Array }) => Math.max(...Array.from(s.position).filter((_, i) => i % 3 === 1))

describe('the two copies of the grass', () => {
  const pairs = {
    tuft: [tuftShape(7, 0.27), tuftShape(7, 0.27, 0, true)],
    turf: [turfShape(24, 0.16), turfShape(24, 0.16, 0, true)],
  } as const
  it.each(Object.entries(pairs))('%s: the fine one has the same blades in the same places, and more', (_name, [coarse, fine]) => {
    expect(fine.index.length).toBeGreaterThan(coarse.index.length * 3)
    expect(Math.abs(top(fine) - top(coarse))).toBeLessThan(0.02)
    // every foot of the coarse copy is one of the fine copy that stays
    const stays = new Set<string>()
    let extra = 0
    for (let v = 0; v < fine.foot!.length; v += 3) {
      if (fine.foot![v + 2] === 1) extra++
      else stays.add(`${fine.foot![v]!.toFixed(4)},${fine.foot![v + 1]!.toFixed(4)}`)
    }
    expect(extra).toBeGreaterThan(0)
    for (let v = 0; v < coarse.foot!.length; v += 3) {
      expect(coarse.foot![v + 2]).toBe(0)
      expect(stays.has(`${coarse.foot![v]!.toFixed(4)},${coarse.foot![v + 1]!.toFixed(4)}`)).toBe(true)
    }
  })
  it('far away costs less than a tuft used to (35 triangles)', () => {
    expect(pairs.tuft[0].index.length / 3).toBeLessThanOrEqual(21)
    expect(pairs.turf[0].index.length / 3).toBe(24)
  })
  it('is bigger where there is no fine one, and still costs less than it used to', () => {
    const { blades, height, close } = Config.parse({})
    const { alone } = close
    const tuft = tuftShape(blades + alone.blades, height * alone.height, 0, false, alone.width)
    /** The sum of its triangles' areas: how much of the lawn a tuft covers. */
    const area = (s: { position: Float32Array; index: ArrayLike<number> }) => {
      const p = (i: number) => [0, 1, 2].map((k) => s.position[s.index[i]! * 3 + k]!)
      let sum = 0
      for (let i = 0; i < s.index.length; i += 3) {
        const [a, b, c] = [p(i), p(i + 1), p(i + 2)] as [number[], number[], number[]]
        const [u, v] = [b.map((x, k) => x - a[k]!), c.map((x, k) => x - a[k]!)] as [number[], number[]]
        sum += Math.hypot(u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!) / 2
      }
      return sum
    }
    expect(area(tuft)).toBeGreaterThan(area(pairs.tuft[0]) * 2)
    expect(tuft.index.length / 3).toBeLessThan(35)
  })
  it('stands in the ground, not on it, and looks to the sky: no blade is lit from below', () => {
    for (const s of [...pairs.tuft, ...pairs.turf, plumeShape(0.5), plumeShape(0.5, true)]) {
      expect(Math.min(...Array.from(s.position).filter((_, i) => i % 3 === 1))).toBeCloseTo(-SUNK, 2)
      for (let v = 1; v < s.normal.length; v += 3) expect(s.normal[v]).toBeGreaterThan(0.25)
    }
  })
})

describe('what stands near the focus', () => {
  /** A plant in the middle of every cell of 20 × 20, row by row. */
  const places: Places = { at: new Float32Array(400 * 16), tint: new Float32Array(1200), count: 400 }
  for (let i = 0; i < 400; i++) {
    places.at[i * 16 + 12] = (i % 20) + 0.5
    places.at[i * 16 + 14] = Math.floor(i / 20) + 0.5
  }
  it('is found by rows', () => {
    expect(firstFrom(places, 0)).toBe(0)
    expect(firstFrom(places, 3)).toBe(60)
    expect(firstFrom(places, 99)).toBe(400)
  })
  it('is all within reach and nothing else, counted even when there is no room for it', () => {
    const out = new Int32Array(400)
    const n = within(places, 10, 6, 4.2, out)
    const want = Array.from({ length: 400 }, (_, i) => i).filter((i) => Math.hypot((i % 20) + 0.5 - 10, Math.floor(i / 20) + 0.5 - 6) <= 4.2)
    expect(Array.from(out.slice(0, n))).toEqual(want)
    expect(within(places, 10, 6, 4.2, new Int32Array(3))).toBe(want.length)
  })
  it('draws in to nothing as the camera pulls back, not at once', () => {
    const c = { distance: 7, pixels: 90, least: 0.5 }
    expect(closeRadius(80, 1, c)).toBe(0)
    expect(closeRadius(90, 1, c)).toBe(0)
    expect(closeRadius(105, 1, c)).toBeCloseTo(3.5)
    expect(closeRadius(200, 2.5, c)).toBe(7)
    // less of it where fewer plants are drawn, none on Low
    expect(closeRadius(200, 0.6, c)).toBeCloseTo(4.2)
    expect(closeRadius(200, 0.3, c)).toBe(0)
  })
})

describe('numbers the shader unpacks', () => {
  it('keep the shade and the growth apart', () => {
    for (const shade of [0, 0.4, 1])
      for (const grew of [0, 0.5, 1]) {
        const b = packGrowth(shade, grew)
        expect(Math.floor(b) / 31).toBeCloseTo(shade, 1)
        expect(b - Math.floor(b)).toBeCloseTo(Math.min(0.99, grew), 5)
      }
  })
})

describe('grass let go', () => {
  it('swings up past where it lay, back, and comes to rest', () => {
    expect(quiver(0)).toBe(0)
    expect(quiver(0.15)).toBeLessThan(-0.4)
    expect(quiver(0.44)).toBeGreaterThan(0.2)
    expect(Math.abs(quiver(2.5))).toBeLessThan(0.01)
    expect(quiver(9)).toBe(0)
  })
  it('is still while the foot is on it', () => {
    const f = new TraceField(16, 0.25)
    f.follow(0, 0)
    const at = () => {
      f.pack()
      return Math.max(...Array.from({ length: 256 }, (_, i) => Math.abs(f.data[i * 4 + 3]! - 128)))
    }
    for (let i = 0; i < 10; i++) {
      f.decay(1 / 60, 6)
      f.stamp(0.1, 0.1, 0.65, 0.7)
    }
    const held = at()
    for (let i = 0; i < 9; i++) f.decay(1 / 60, 6)
    expect(held).toBeLessThan(8)
    expect(at()).toBeGreaterThan(30)
  })
})
