/** The camera's way to a place spoken of: it starts and ends where it should, rises over a long way, and turns the short way round. */
import { describe, expect, it } from 'vitest'
import { flightSeconds, flyAt, placeShot, type FlightSettings } from '../../../src/plugins/cutscene/flight'
import type { Shot } from '../../../src/plugins/cutscene/shot'

const cfg: FlightSettings = { placePitch: 24, placeRoom: 1.6, placeLift: 0.18, flySeconds: 1.3, flyPerBlock: 0.022, flyMost: 3, flyZoom: 0.7, flyPitch: 18 }
const shot = (more: Partial<Shot> = {}): Shot => ({ x: 0, y: 5, z: 0, yaw: 0, pitch: 15, zoom: 5.6, clip: 8.5, ...more })
const VIEW = 24

describe('a flight', () => {
  const from = shot()
  const to = shot({ x: 60, z: 30, yaw: 350, zoom: 3, clip: 200 })
  const at = (f: number) => flyAt(from, to, f, cfg, shot())

  it('begins in one shot and ends in the other', () => {
    expect(at(0)).toEqual(from)
    const end = at(1)
    for (const k of ['x', 'y', 'z', 'pitch', 'zoom', 'clip'] as const) expect(end[k]).toBeCloseTo(to[k], 5)
    expect(end.yaw).toBeCloseTo(-10) // (the short way round)
  })

  it('rises over a long way, and hardly at all over a short one', () => {
    expect(at(0.5).zoom).toBeLessThan(1.2)
    expect(at(0.5).pitch).toBeGreaterThan(30)
    expect(flyAt(from, shot({ x: 6 }), 0.5, cfg, shot()).zoom).toBeCloseTo(5.6)
  })

  it('has no jumps: every step of it is a small one, and it starts and stops gently', () => {
    let was = at(0)
    let most = 0
    const steps: number[] = []
    for (let f = 0.01; f <= 1.0001; f += 0.01) {
      const now = at(Math.min(1, f))
      const seen = (Math.hypot(now.x - was.x, now.z - was.z) * now.zoom) / VIEW // (in heights of the picture)
      steps.push(seen)
      most = Math.max(most, seen)
      was = now
    }
    expect(most).toBeLessThan(0.12)
    expect(steps[0]).toBeLessThan(most / 10)
    expect(steps.at(-1)).toBeLessThan(most / 10)
  })

  it('takes longer over a longer way, up to a point', () => {
    const secs = (x: number) => flightSeconds(from, shot({ x }), cfg)
    expect(secs(5)).toBeLessThan(secs(40))
    expect(secs(500)).toBe(3)
  })
})

describe('a place in the picture', () => {
  it('is whole in it, on a wide screen and an upright one', () => {
    const place = { x: 10, y: 5, z: 10, reach: 4, height: 4 }
    for (const aspect of [1.7, 0.5]) {
      const s = placeShot(place, 30, aspect, VIEW, cfg, shot())
      const half = VIEW / 2 / s.zoom
      expect(half * aspect).toBeGreaterThan(place.reach)
      expect(half).toBeGreaterThan(place.height / 2)
    }
  })
})
