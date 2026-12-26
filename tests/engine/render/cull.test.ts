import { describe, expect, it } from 'vitest'
import { EngineConfigSchema } from '../../../src/engine/engineConfig'
import { IsoCamera } from '../../../src/engine/render/IsoCamera'
import { aimCull, inView, rollOf, shadowHalf, shownCurvature, type CullView } from '../../../src/engine/render/ViewCull'

const view: CullView = { x: 64, y: 10, z: 64, fx: 0, fz: -1, halfW: 6, halfH: 4, pitch: Math.PI / 4, curvature: 0, margin: 2 }

describe('view culling', () => {
  it('keeps what is in the picture and hides what is outside', () => {
    expect(inView(view, 64, 10, 64, 1)).toBe(true)
    expect(inView(view, 71, 10, 64, 1)).toBe(true) // just past the edge: the margin
    expect(inView(view, 80, 10, 64, 1)).toBe(false)
    expect(inView(view, 64, 10, 40, 1)).toBe(false)
    expect(inView(view, 80, 10, 64, 12)).toBe(true) // a big thing reaches in
  })
  it('knows far things sink on a curved world', () => {
    const wide = { ...view, halfW: 100, halfH: 60 }
    expect(inView(wide, 64, 10, 64 - 110, 1)).toBe(false)
    expect(inView({ ...wide, curvature: 0.0025 }, 64, 10, 64 - 110, 1)).toBe(true)
  })
  it('keeps the world bend anchored when a cinematic moves the camera focus', () => {
    const shot = { ...view, y: 2, curveOffset: 40, curvature: 0.005, margin: 0, halfH: 2 }
    // The surface is eight blocks below the unbent point, at the center of the shot.
    expect(inView(shot, 64, 10, 64, 0)).toBe(true)
    expect(inView({ ...shot, curveOffset: 0 }, 64, 10, 64, 0)).toBe(false)
  })
  describe('behind the horizon', () => {
    // looking north from 20 blocks back and 12 up, at the ground at sea level (8), the world rolling by 0.02
    const camera = {
      viewTarget: { x: 64, y: 8, z: 64 },
      halfWidth: 200,
      halfHeight: 200,
      viewPitch: 30,
      viewDistance: 24,
      forwardXZ: () => ({ x: 0, z: -1 }),
      eye: { x: 64, y: 20, z: 84 },
    }
    const aimed = (floor?: number, curvature = 0.02): CullView => {
      const c: CullView = { ...view }
      aimCull(
        c,
        camera,
        { x: 64, z: 64 },
        { curvature, eyeCurvature: curvature },
        { cullMargin: 0, horizonDepth: 2 },
        floor === undefined ? undefined : floor + 2,
      )
      return c
    }
    it('finds where the line of sight grazes the world', () => {
      const c = aimed(8)
      // from s = -20, 12 over the floor: touch = -20 + √(12 / 0.02 + 400)
      expect(c.horizonFrom).toBeCloseTo(-20 + Math.sqrt(1000), 6)
      // the line passes through the eye and touches the rolled floor
      expect(c.horizonTop! - c.horizonSlope! * -20).toBeCloseTo(20, 6)
      expect(c.horizonTop! - c.horizonSlope! * c.horizonFrom!).toBeCloseTo(8 - 0.02 * c.horizonFrom! ** 2, 6)
    })
    it('hides what stands behind it and keeps what rises over it', () => {
      const c = aimed(8)
      expect(inView(c, 64, 8.5, 64 - 5, 0.5)).toBe(true) // before the horizon
      expect(inView(c, 64, 8.5, 64 - 30, 0.5)).toBe(false) // a flower far behind it
      expect(inView(aimed(), 64, 8.5, 64 - 30, 0.5)).toBe(true) // …drawn while nothing is known to hide it
      expect(inView(c, 64, 8.5, 64 - 30, 12)).toBe(true) // a tower there shows over the edge
      expect(inView(c, 64 + 40, 8.5, 64 - 30, 0.5)).toBe(false) // the world rolls the same all across the picture
    })
    it('keeps a thing whose near side is still on this side', () => {
      const c = aimed(8)
      const edge = c.horizonFrom!
      expect(inView(c, 64, 8.5, 64 - (edge + 2), 3)).toBe(true)
    })
    it('is off on a flat world and with the camera under the floor', () => {
      expect(aimed(8, 0).horizonFrom).toBeUndefined()
      expect(aimed(40).horizonFrom).toBeUndefined()
    })
  })
  it('turns with the camera', () => {
    const east = { ...view, fx: 1, fz: 0 }
    expect(inView(east, 64, 10, 64 + 12, 1)).toBe(false) // now sideways
    expect(inView(view, 64 + 12, 10, 64, 1)).toBe(false)
  })
  it('fits the shadow map to the picture, up to a limit', () => {
    expect(shadowHalf(view, 4, 60, 36)).toBe(16)
    expect(shadowHalf({ ...view, halfW: 500 }, 4, 60, 36)).toBe(60)
  })
})

describe('how fast the world rolls away', () => {
  const style = { curvature: 0.02, eyeCurvature: 0.0025 }
  it('strongly from above, gently from the eyes, and in between on the way', () => {
    expect(shownCurvature(style, 0)).toBe(0.02)
    expect(shownCurvature(style, 1)).toBeCloseTo(0.0025)
    expect(shownCurvature(style, 0.5)).toBeCloseTo(0.01125)
  })
  it('never more from the eyes than from above: a flat world stays flat', () => {
    expect(shownCurvature({ curvature: 0, eyeCurvature: 0.0025 }, 1)).toBe(0)
    expect(shownCurvature({ curvature: 0.001, eyeCurvature: 0.0025 }, 1)).toBeCloseTo(0.001)
  })
})

describe('in a closed room', () => {
  const cfg = { style: { curvature: 0.02, eyeCurvature: 0.0025 }, interior: { curvature: 0 } }
  it('nothing rolls away; an open-air place keeps the roll of the island', () => {
    expect(shownCurvature(rollOf(cfg, false), 0)).toBe(0)
    expect(shownCurvature(rollOf(cfg, true), 0)).toBe(0.02)
  })
})

describe('seen from the eyes', () => {
  // standing at (64, 64), eyes 1.25 up, looking along +z through a lens of 60° by 90°
  const view = (eyes: number): CullView => ({
    ...{ x: 64, y: 8, z: 64, fx: 0, fz: 1, halfW: 3, halfH: 2, pitch: Math.PI / 6, curvature: 0, margin: 0, dist: 13 },
    ...{ eyes, eyeX: 64, eyeY: 9.25, eyeZ: 64, eyeTanW: 1, eyeTanH: Math.tan(Math.PI / 6) },
  })
  it('draws what stands far ahead and to the side, which the view from above leaves out', () => {
    expect(inView(view(0), 84, 9, 104, 1)).toBe(false)
    expect(inView(view(1), 84, 9, 104, 1)).toBe(true)
  })
  it('leaves out what is behind the back, beside the lens or over it', () => {
    expect(inView(view(1), 64, 9, 60, 1)).toBe(false)
    expect(inView(view(1), 90, 9, 74, 1)).toBe(false)
    expect(inView(view(1), 64, 40, 74, 1)).toBe(false)
    // (a big thing reaches into the picture from outside it)
    expect(inView(view(1), 90, 9, 74, 12)).toBe(true)
  })
  it('follows the ground as it rolls away', () => {
    const rolled = { ...view(1), curvature: 0.01 }
    // 40 ahead the ground has sunk by 16: a thing 16 up stands at the eyes' height there, one on the ground is under the lens
    expect(inView(rolled, 64, 25, 104, 1)).toBe(true)
    expect(inView({ ...rolled, eyeTanH: 0.2 }, 64, 9, 104, 1)).toBe(false)
  })
  it('looking up or down takes the lens with it', () => {
    const up = { ...view(1), eyeSin: Math.sin(Math.PI / 3), eyeCos: Math.cos(Math.PI / 3) }
    // high over the head: out of the level lens, in the one looking 60° up — which has lost the ground ahead
    expect(inView(view(1), 64, 40, 74, 1)).toBe(false)
    expect(inView(up, 64, 40, 74, 1)).toBe(true)
    expect(inView(view(1), 64, 9, 84, 1)).toBe(true)
    expect(inView(up, 64, 9, 84, 1)).toBe(false)
  })
  it('on the way between the views draws what either shows', () => {
    // under the feet: in the picture from above, behind the lens
    expect(inView(view(1), 64, 8, 63, 0.5)).toBe(false)
    expect(inView(view(0.5), 64, 8, 63, 0.5)).toBe(true)
    expect(inView(view(0.5), 84, 9, 104, 1)).toBe(true)
  })
})

describe('the shadow map of the view from the eyes', () => {
  const cfg = EngineConfigSchema.parse({})
  const { shadowMargin, shadowRange, eyeShadowRange } = cfg.render
  const half = (v: CullView) => shadowHalf(v, shadowMargin, shadowRange, eyeShadowRange)
  const seen = (mode: 'top' | 'eye', zoom: number) => {
    const iso = new IsoCamera({ ...cfg.camera, zoom })
    iso.resize(1600, 900)
    iso.target.set(64, 8, 64)
    iso.setView(mode)
    for (let i = 0; i < 200; i++) iso.update(0.1)
    const v: CullView = { ...view }
    aimCull(v, iso, iso.target, cfg.style, cfg.render, 7)
    return v
  }
  it('reaches as far whatever the zoom of the view from above was', () => {
    const usual = seen('eye', cfg.camera.zoom)
    // a tree 30 blocks ahead is in the picture, and so is its shadow
    expect(inView(usual, 64 + usual.fx * 30, 9, 64 + usual.fz * 30, 1)).toBe(true)
    expect(half(usual)).toBeGreaterThanOrEqual(30)
    expect(half(seen('eye', cfg.camera.minZoom))).toBe(half(usual))
    expect(half(seen('eye', cfg.camera.maxZoom))).toBe(half(usual))
  })
  it("is the picture's own size from above, and never past the shadow range", () => {
    const top = seen('top', cfg.camera.zoom)
    expect(half(top)).toBe(shadowHalf({ halfW: top.halfW, halfH: top.halfH, pitch: top.pitch }, shadowMargin, shadowRange, eyeShadowRange))
    expect(half(top)).toBeLessThan(eyeShadowRange)
    expect(shadowHalf(seen('eye', cfg.camera.zoom), shadowMargin, 24, eyeShadowRange)).toBe(24)
  })
  it('goes from one to the other as the view does', () => {
    const v = { ...seen('top', cfg.camera.zoom) }
    let was = half(v)
    for (let eyes = 0; eyes <= 1; eyes += 0.05) {
      const now = half({ ...v, eyes })
      expect(now).toBeGreaterThanOrEqual(was)
      expect(now - was).toBeLessThanOrEqual(4)
      was = now
    }
  })
})
