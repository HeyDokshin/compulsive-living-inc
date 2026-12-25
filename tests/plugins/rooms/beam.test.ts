import { describe, expect, it } from 'vitest'
import { beamSheets } from '../../../src/plugins/rooms/beam'

const shape = { width: 1.2, from: 0.85, to: 1.95, depth: 2.3, sheets: 16 }
/** The middle of each sheet: how high, how far into the room, how bright. */
const middles = (s: ReturnType<typeof beamSheets>) =>
  Array.from({ length: s.position.length / 12 }, (_, i) => ({
    y: (s.position[i * 12 + 1]! + s.position[i * 12 + 7]!) / 2,
    z: s.position[i * 12 + 2]!,
    light: s.color[i * 12]!,
  }))

describe('the light in the air under a window', () => {
  it('goes down from the window into the room, fainter on the way', () => {
    const m = middles(beamSheets(shape))
    expect(m).toHaveLength(16)
    expect(m[0]!.y).toBeGreaterThan(1.3)
    expect(m.at(-1)!.y).toBeLessThan(0.1)
    for (let i = 1; i < m.length; i++) {
      expect(m[i]!.z).toBeGreaterThan(m[i - 1]!.z)
      expect(m[i]!.y).toBeLessThan(m[i - 1]!.y)
      expect(m[i]!.light).toBeLessThan(m[i - 1]!.light)
    }
  })
  it('stands clear of the wall and never reaches past where it comes down', () => {
    for (const { z } of middles(beamSheets(shape))) expect(z > 0 && z < shape.depth).toBe(true)
  })
  it('is as bright in all, however many sheets it is drawn in; no one of them is a wall of light', () => {
    const sum = (n: number) => middles(beamSheets({ ...shape, sheets: n })).reduce((s, m) => s + m.light, 0)
    expect(sum(8)).toBeCloseTo(sum(32), 4)
    expect(Math.max(...middles(beamSheets(shape)).map((m) => m.light))).toBeLessThan(sum(16) / 8)
  })
})
