import { describe, expect, it } from 'vitest'
import type { Box } from '../../../src/plugins/museum/forms'
import { laneFor, shareThatFits, swim, type FishSize, type Swimmer } from '../../../src/plugins/museum/swim'

const TANKS: Record<string, Box> = {
  sea: { x0: 1, y0: 9.6, z0: 1, x1: 16, y1: 11.7, z1: 3 },
  pond: { x0: 1, y0: 9.6, z0: 4, x1: 3, y1: 11.2, z1: 11 },
  'one cell': { x0: 5, y0: 9.8, z0: 5, x1: 5.94, y1: 10.5, z1: 5.94 },
}
const FISH: Record<string, FishSize> = {
  minnow: { long: 0.36, high: 0.2, wide: 0.2 },
  swordfish: { long: 1.35, high: 0.5, wide: 0.54 },
  sunfish: { long: 0.9, high: 1.35, wide: 0.3 },
  ray: { long: 1.05, high: 0.15, wide: 0.86 },
}
const fresh = (): Swimmer => ({ at: 0.7, beat: 0, x: 0, y: 0, z: 0, yaw: 0, bend: 0 })

describe.each(Object.keys(TANKS))('in %s', (tank) => {
  const box = TANKS[tank]!
  it.each(Object.keys(FISH))('a %s never cuts the glass or leaves the water, turns gently and never stops', (who) => {
    const k = shareThatFits(FISH[who]!, box)
    expect(k).toBeGreaterThan(0.2)
    const size = { long: FISH[who]!.long * k, high: FISH[who]!.high * k, wide: FISH[who]!.wide * k }
    for (const [x, z, level, way] of [
      [0.1, 0.1, 0, 1],
      [0.5, 0.9, 1, -1],
      [0.99, 0.5, 0.5, 1],
    ] as const) {
      const wish = { x: box.x0 + (box.x1 - box.x0) * x, z: box.z0 + (box.z1 - box.z0) * z, roam: 2, level, pace: 0.3 * way, phase: x * 9 }
      const lane = laneFor(wish, size, box)
      const s = fresh()
      const dt = 1 / 60
      swim(s, lane, size.long, dt, 0)
      for (let i = 1; i < 60 * 40; i++) {
        const was = { ...s }
        swim(s, lane, size.long, dt, i * dt)
        // its box, turned as it is
        const [c, n] = [Math.abs(Math.cos(s.yaw)), Math.abs(Math.sin(s.yaw))]
        const [ex, ez] = [(c * size.long + n * size.wide) / 2, (n * size.long + c * size.wide) / 2]
        expect(s.x - ex).toBeGreaterThan(box.x0)
        expect(s.x + ex).toBeLessThan(box.x1)
        expect(s.z - ez).toBeGreaterThan(box.z0)
        expect(s.z + ez).toBeLessThan(box.z1)
        expect(s.y).toBeGreaterThan(box.y0)
        expect(s.y + size.high).toBeLessThan(box.y1)
        const turned = Math.abs(Math.atan2(Math.sin(s.yaw - was.yaw), Math.cos(s.yaw - was.yaw)))
        expect(turned / dt).toBeLessThan(6)
        // it goes where its nose points
        const [dx, dz] = [s.x - was.x, s.z - was.z]
        const gone = Math.hypot(dx, dz)
        expect(gone).toBeGreaterThan(0)
        expect((dx * Math.cos(s.yaw) - dz * Math.sin(s.yaw)) / gone).toBeGreaterThan(0.95)
      }
    }
  })
})
