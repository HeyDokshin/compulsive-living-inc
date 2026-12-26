import { describe, expect, it } from 'vitest'
import type { Box } from '../../../src/plugins/museum/forms'
import { giveWay, laneFor, shareThatFits, swim, type FishSize, type Swimmer } from '../../../src/plugins/museum/swim'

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
const fresh = (): Swimmer => ({ at: 0.7, beat: 0, x: 0, y: 0, z: 0, yaw: 0, bend: 0, lift: 0, push: 0, rise: 0 })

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

it('fish of a crowded tank pass over and under each other, smoothly and inside the water', () => {
  const box: Box = { x0: 0, y0: 0.5, z0: 0, x1: 8.94, y1: 1.65, z1: 1.94 }
  const longs = [0.36, 0.46, 0.6, 0.8, 1.05]
  const all = Array.from({ length: 22 }, (_, i) => {
    const long = longs[(i * 7) % 5]!
    const asked = { long, high: long * 0.36, wide: long * 0.3 }
    const k = shareThatFits(asked, box)
    const size = { long: long * k, high: asked.high * k, wide: asked.wide * k }
    const wish = {
      x: (i % 9) + 0.5,
      z: i < 9 ? 0.5 : 1.5,
      roam: 2,
      level: (i * 0.618 + 0.35) % 1,
      pace: 0.3 * (0.8 + 0.4 * ((i * 0.37) % 1)) * (i % 2 ? 1 : -1),
      phase: (i * 2.4) % 6.28,
    }
    return { size, lane: laneFor(wish, size, box) }
  })
  const run = (yielding: boolean) => {
    const fish = all.map(({ lane }) => ({ ...fresh(), at: lane.phase }))
    const [lanes, sizes, tank] = [all.map((f) => f.lane), all.map((f) => f.size), all.map((_, i) => i)]
    const dt = 1 / 60
    let through = 0
    for (let n = 0; n < 60 * 60; n++) {
      const was = fish.map((s) => s.lift)
      fish.forEach((s, i) => swim(s, lanes[i]!, sizes[i]!.long, dt, n * dt))
      if (yielding) giveWay(tank, fish, lanes, sizes, dt)
      if (n < 120) continue
      for (let i = 0; i < fish.length; i++) {
        const [a, sa] = [fish[i]!, sizes[i]!]
        expect(a.y).toBeGreaterThan(box.y0)
        expect(a.y + sa.high).toBeLessThan(box.y1)
        expect(Math.abs(a.lift - was[i]!) / dt).toBeLessThan(0.61)
        for (let k = 0; k < i; k++) {
          const [b, sb] = [fish[k]!, sizes[k]!]
          const deep = (sa.high + sb.high) / 2 - Math.abs(a.y + sa.high / 2 - b.y - sb.high / 2)
          if (deep > 0.25 * Math.min(sa.high, sb.high) && Math.hypot(a.x - b.x, a.z - b.z) < (sa.wide + sb.wide) / 2) through++
        }
      }
    }
    return through
  }
  const [blind, polite] = [run(false), run(true)]
  expect(blind).toBeGreaterThan(1000)
  expect(polite).toBeLessThan(blind * 0.15)
})
