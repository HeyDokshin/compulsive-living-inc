import { describe, expect, it } from 'vitest'
import type { WebGLRenderer } from 'three'
import { buildGradeLut, gradeColor, gradeKey, NEUTRAL_GRADE, type GradeSettings } from '../src/engine/render/gradeLut'
import { shIrradiance, skySH, type SkyLook } from '../src/engine/render/skyLight'
import { FrameGovernor, type GovernorSettings } from '../src/engine/render/frameGovernor'

describe('grade LUT', () => {
  const out: [number, number, number] = [0, 0, 0]

  it('is the identity when neutral', () => {
    const lut = buildGradeLut(5, NEUTRAL_GRADE)
    expect(lut.length).toBe(5 ** 3 * 4)
    // red fastest, then green, then blue
    const at = (r: number, g: number, b: number) => [...lut.slice((r + g * 5 + b * 25) * 4, (r + g * 5 + b * 25) * 4 + 4)]
    expect(at(0, 0, 0)).toEqual([0, 0, 0, 1])
    expect(at(4, 0, 0)).toEqual([1, 0, 0, 1])
    expect(at(0, 2, 4)).toEqual([0, 0.5, 1, 1])
  })

  it('warms, desaturates, lifts and tints', () => {
    const g = (p: Partial<GradeSettings>) => gradeColor(0.5, 0.5, 0.5, { ...NEUTRAL_GRADE, ...p }, out).slice()
    const warm = g({ warmth: 1 })
    expect(warm[0]).toBeGreaterThan(warm[2]!)
    const grey = gradeColor(0.9, 0.2, 0.1, { ...NEUTRAL_GRADE, saturation: 0 }, out)
    expect(grey[0]).toBeCloseTo(grey[1]!, 5)
    expect(grey[1]).toBeCloseTo(grey[2]!, 5)
    const lifted = gradeColor(0, 0, 0, { ...NEUTRAL_GRADE, lift: 0.1, liftColor: [1, 0.5, 1] }, out).slice()
    expect(lifted).toEqual([0.1, 0.05, 0.1])
    // shadows to blue, highlights to orange
    const split = {
      ...NEUTRAL_GRADE,
      shadowTint: [0.3, 0.4, 0.8] as [number, number, number],
      shadowAmount: 0.5,
      highlightTint: [0.9, 0.6, 0.3] as [number, number, number],
      highlightAmount: 0.5,
    }
    const dark = gradeColor(0.1, 0.1, 0.1, split, out).slice()
    const light = gradeColor(0.9, 0.9, 0.9, split, out).slice()
    expect(dark[2]).toBeGreaterThan(dark[0]!)
    expect(light[0]).toBeGreaterThan(light[2]!)
  })

  it('stays within 0..1 and keys on every setting', () => {
    const wild = { ...NEUTRAL_GRADE, saturation: 2, contrast: 1.5, warmth: 1, lift: 0.2 }
    for (const v of buildGradeLut(4, wild)) expect(v >= 0 && v <= 1).toBe(true)
    expect(gradeKey(wild)).not.toBe(gradeKey(NEUTRAL_GRADE))
    expect(gradeKey({ ...NEUTRAL_GRADE })).toBe(gradeKey(NEUTRAL_GRADE))
  })
})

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

describe('frame governor', () => {
  const s: GovernorSettings = { targetFps: 50, minScale: 0.7, step: 0.1, interval: 1, headroom: 0.1, calmToRaise: 2, cooldown: 10, slowToDrop: 2, hitch: 0.25 }
  /** Feed `seconds` of frames of `dt`, return the verdicts that were not 'none'. */
  const run = (g: FrameGovernor, dt: number, seconds: number) => {
    const out: string[] = []
    for (let t = 0; t < seconds; t += dt) {
      const v = g.update(dt, s)
      if (v !== 'none') out.push(v)
    }
    return out
  }

  it('keeps full resolution while frames are on time', () => {
    const g = new FrameGovernor()
    expect(run(g, 1 / 60, 10)).toEqual([])
    expect(g.scale).toBe(1)
  })

  it('steps down while late, then asks for a lower quality', () => {
    const g = new FrameGovernor()
    expect(run(g, 1 / 30, 3.2)).toEqual(['scale', 'scale', 'scale'])
    expect(g.scale).toBeCloseTo(0.7)
    expect(run(g, 1 / 30, 2)).toEqual(['drop'])
    expect(g.scale).toBe(1)
  })

  it('climbs back after a calm, but not straight into a scale that was too much', () => {
    const g = new FrameGovernor()
    run(g, 1 / 30, 1.02)
    expect(g.scale).toBeCloseTo(0.9)
    // calm: the failed scale (1) waits out its cooldown
    expect(run(g, 1 / 60, 5)).toEqual([])
    expect(run(g, 1 / 60, 8)).toEqual(['scale'])
    expect(g.scale).toBe(1)
  })

  it('ignores hitches and hidden tabs', () => {
    const g = new FrameGovernor()
    expect(run(g, 0.5, 20)).toEqual([])
    expect(g.scale).toBe(1)
  })
})

describe('sky picture for reflections', () => {
  it('is the zenith straight up, the horizon round the middle, the glow towards the sun', async () => {
    const { skyEquirect } = await import('../src/engine/render/skyLight')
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

describe('SceneLighting (Phase 3)', async () => {
  const three = await import('three')
  const { EngineConfigSchema } = await import('../src/engine/engineConfig')
  const { SceneLighting } = await import('../src/engine/render/SceneLighting')
  const skyLightMod = await import('../src/engine/render/skyLight')

  it('tracks outdoors rooms, caches SH updates, disposes disabled bulb shadow maps, and cleans up', () => {
    const cfg = EngineConfigSchema.parse({})
    cfg.light.dayCycle = true
    cfg.light.time = 12
    cfg.fx.pipeline = 'hdr'
    cfg.fx.sky.enabled = true
    cfg.render.water.reflections = false
    cfg.render.lamps.lights = 1
    cfg.render.lamps.shadows = 1

    const scene = new three.Scene()
    const fakeRenderer = {
      shadowMap: { enabled: false, type: three.PCFShadowMap },
      toneMapping: 0,
      toneMappingExposure: 1,
      capabilities: { isWebGL2: false },
      extensions: { has: () => false },
    } as unknown as WebGLRenderer

    const lighting = new SceneLighting(scene, fakeRenderer, cfg)
    lighting.applyConfig()
    const waterMat = new three.MeshStandardMaterial()
    const target = new three.Vector3(0, 0, 0)
    const quat = new three.Quaternion()
    const cull = { x: 0, y: 0, z: 0, fx: 0, fz: -1, halfW: 10, halfH: 10, pitch: 0.7, curvature: 0, margin: 4 }

    // First outdoors update populates probe SH coefficients cleanly
    lighting.update({ dt: 0, cull, target, cameraQuat: quat, pipeline: 'hdr', hdr: null, waterMaterial: waterMat })
    expect(lighting.probe.intensity).toBe(1)
    const expected = skyLightMod.shIrradiance(new Float32Array(lighting.probe.sh.coefficients.flatMap((v) => [v.x, v.y, v.z])), 0, 1, 0)
    expect(expected[1]).toBeGreaterThan(0)

    // Indoor room allocates 1 bulb and respects shadows; simulate a shadow map and disable outdoors
    lighting.outdoors = false
    lighting.lamps.add(1, 2, 3, 1, 0.8, 0.5, 2, 6)
    lighting.update({ dt: 0, cull, target, cameraQuat: quat, pipeline: 'hdr', hdr: null, waterMaterial: waterMat })
    expect(lighting.bulbs).toHaveLength(1)
    let shadowDisposed = 0
    ;(lighting.bulbs[0]!.shadow as unknown as { map: { dispose: () => void } | null }).map = { dispose: () => shadowDisposed++ }

    // Switching back to an open outdoor islet disposes the indoor bulb shadow map and restores outdoor mode
    lighting.outdoors = true
    lighting.update({ dt: 0, cull, target, cameraQuat: quat, pipeline: 'hdr', hdr: null, waterMaterial: waterMat })
    expect(shadowDisposed).toBe(1)
    expect(lighting.bulbs[0]!.visible).toBe(false)

    lighting.dispose()
    waterMat.dispose()
    expect(lighting.bulbs).toHaveLength(0)
  })
})
