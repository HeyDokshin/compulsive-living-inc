import { describe, expect, it } from 'vitest'
import { FALL_GLSL, fallingAt, seedOf, type FallBox, type FallClock } from '../../../src/plugins/weather/fall'

const box: FallBox = { x: 100, y: 20, z: 50, r: 15, bottom: -3, height: 13 }
const at = (i: number, clock: FallClock, b: FallBox = box): [number, number, number] => {
  const seed: [number, number, number, number] = [0, 0, 0, 0]
  const out: [number, number, number] = [0, 0, 0]
  seedOf(i, seed)
  fallingAt(seed, clock, b, out)
  return out
}
const still: FallClock = { fallen: 0, drifted: 0, time: 0, sway: 0 }

describe('a drop placed without being remembered', () => {
  it('each drop has its own seed, the same every time', () => {
    const a: [number, number, number, number] = [0, 0, 0, 0]
    const b: [number, number, number, number] = [0, 0, 0, 0]
    seedOf(7, a)
    seedOf(7, b)
    expect(a).toEqual(b)
    seedOf(8, b)
    expect(a).not.toEqual(b)
    for (const v of a.slice(0, 3)) expect(v).toBeGreaterThanOrEqual(0)
    for (const v of a.slice(0, 3)) expect(v).toBeLessThan(1)
  })

  it('stays in the box around the camera, and the drops fill it', () => {
    let low = 0
    let east = 0
    for (let i = 0; i < 2000; i++) {
      const [x, y, z] = at(i, { fallen: 37.3, drifted: 12.1, time: 4, sway: 0.6 })
      expect(Math.abs(x - 100)).toBeLessThanOrEqual(15 + 1e-6)
      expect(Math.abs(z - 50)).toBeLessThanOrEqual(15 + 1e-6)
      expect(y).toBeGreaterThanOrEqual(17 - 1e-6)
      expect(y).toBeLessThanOrEqual(30 + 1e-6)
      if (y < 23.5) low++
      if (x > 100) east++
    }
    expect(low).toBeGreaterThan(800)
    expect(low).toBeLessThan(1200)
    expect(east).toBeGreaterThan(800)
    expect(east).toBeLessThan(1200)
  })

  it('falls as far as the clock says, then starts again at the top somewhere else', () => {
    // half a block of fall: half a block lower in its own column, or round to the top
    let straight = 0
    for (let i = 0; i < 50; i++) {
      const a = at(i, still)
      const b = at(i, { ...still, fallen: 0.5 })
      if (b[1] > a[1]) {
        expect(b[1] - a[1], `drop ${i}`).toBeCloseTo(box.height - 0.5, 6)
        continue
      }
      straight++
      expect(a[1] - b[1], `drop ${i}`).toBeCloseTo(0.5, 6)
      expect(b[0], `drop ${i}`).toBeCloseTo(a[0], 6)
    }
    expect(straight).toBeGreaterThan(40)
    let moved = 0
    for (let i = 0; i < 50; i++) {
      const p = at(i, still)
      const q = at(i, { ...still, fallen: 13 })
      // a whole height later it is at the same height again, in another column
      expect(q[1]).toBeCloseTo(p[1], 5)
      if (Math.abs(q[0] - p[0]) > 0.5 || Math.abs(q[2] - p[2]) > 0.5) moved++
    }
    expect(moved).toBeGreaterThan(40)
  })

  it('a pause changes nothing: the same clock gives the same drops', () => {
    const clock = { fallen: 91.25, drifted: 3, time: 60, sway: 0.6 }
    expect(at(11, clock)).toEqual(at(11, { ...clock }))
  })

  it('the camera does not drag the drops along: they stand in the world until they leave the box', () => {
    const p = at(5, still)
    const moved = at(5, still, { ...box, x: 100.4, z: 50.3 })
    // where it was, or a whole box (30 across) away
    const round = (v: number) => Math.round(Math.abs(v) * 1e6) / 1e6
    expect([0, 30]).toContain(round(moved[0] - p[0]))
    expect([0, 30]).toContain(round(moved[2] - p[2]))
  })

  it('wind carries them sideways, and flakes sway about their path', () => {
    const p = at(9, still)
    const blown = at(9, { ...still, drifted: 1 })
    const dx = (((blown[0] - p[0]) % 30) + 30) % 30
    expect(dx).toBeCloseTo(1, 6)
    const swayed = at(9, { ...still, time: 1, sway: 0.6 })
    expect(Math.abs(swayed[0] - p[0])).toBeGreaterThan(0)
    expect(Math.abs(swayed[0] - p[0])).toBeLessThan(1)
  })

  it('the shader places a drop by the same rule', () => {
    expect(FALL_GLSL).toContain('vec3 fallPos()')
    expect(FALL_GLSL).toContain('mod(fy, uFallBox.z)')
    expect(FALL_GLSL).toContain('floor(fy / uFallBox.z)')
  })
})
