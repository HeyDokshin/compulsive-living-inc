import { describe, expect, it } from 'vitest'
import { shIrradiance, skyEquirect, skySH, type SkyLook } from '../../../src/engine/render/skyLight'

describe('sky light', () => {
  const look = (p: Partial<SkyLook> = {}): SkyLook => ({
    zenith: [0.6, 0.7, 1],
    horizon: [0.6, 0.7, 1],
    ground: [0.6, 0.7, 1],
    sun: [1, 0.6, 0.3],
    sunDir: [1, 0, 0],
    intensity: 1.5,
    horizonFalloff: 0.5,
    glow: 0,
    glowPower: 4,
    ...p,
  })

  it('lights like a hemisphere light: one colour C at strength k gives C·k', () => {
    const sh = skySH(look())
    for (const n of [
      [0, 1, 0],
      [0, -1, 0],
      [1, 0, 0],
      [0, 0, -1],
    ] as const) {
      const e = shIrradiance(sh, n[0], n[1], n[2])
      expect(e[0]).toBeCloseTo(0.9, 1)
      expect(e[2]).toBeCloseTo(1.5, 1)
    }
  })

  it('is brighter from above than below, and warm on the side facing a low sun', () => {
    const sh = skySH(look({ ground: [0.2, 0.15, 0.1], glow: 2, sunDir: [1, 0.1, 0] }))
    const up = shIrradiance(sh, 0, 1, 0)
    const down = shIrradiance(sh, 0, -1, 0)
    expect(up[1]).toBeGreaterThan(down[1]! * 1.5)
    const toSun = shIrradiance(sh, 1, 0, 0)
    const away = shIrradiance(sh, -1, 0, 0)
    expect(toSun[0]).toBeGreaterThan(away[0]! * 1.3)
    expect(toSun[0] / toSun[2]!).toBeGreaterThan(away[0]! / away[2]!)
  })

  it('reuses the output array', () => {
    const out = new Float32Array(27)
    expect(skySH(look(), out)).toBe(out)
  })
})

describe('sky picture for reflections', () => {
  it('is the zenith straight up, the horizon round the middle, the glow towards the sun', () => {
    const W = 32
    const H = 16
    const look = {
      zenith: [0.2, 0.4, 0.9] as [number, number, number],
      horizon: [0.9, 0.7, 0.5] as [number, number, number],
      ground: [0.3, 0.3, 0.2] as [number, number, number],
      sun: [1, 0.8, 0.5] as [number, number, number],
      sunDir: [1, 0.05, 0] as const,
      intensity: 3,
      horizonFalloff: 0.5,
      glow: 1,
      glowPower: 8,
    }
    const px = skyEquirect(look, W, H, new Float32Array(W * H * 4))
    const at = (i: number, j: number, c: number) => px[(i + j * W) * 4 + c]!
    // the top row: blue as the zenith (no intensity in the picture)
    expect(at(0, H - 1, 2)).toBeGreaterThan(at(0, H - 1, 0))
    expect(at(0, H - 1, 2)).toBeLessThan(1)
    // just above the horizon, away from the sun (u = 0 looks down -x): warm like the horizon
    expect(at(0, H / 2, 0)).toBeGreaterThan(at(0, H / 2, 2))
    // towards the sun (+x is the middle column), brighter than away from it
    expect(at(W / 2, H / 2, 0)).toBeGreaterThan(at(0, H / 2, 0))
  })
})
