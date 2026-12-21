import { surfaceQuad } from '../../../src/engine/render/surfaceGrid'
import { EngineConfigSchema } from '../../../src/engine/engineConfig'
import { IsoCamera, shotNear } from '../../../src/engine/render/IsoCamera'
import { describe, expect, it } from 'vitest'
import { inView, shadowHalf, type CullView } from '../../../src/engine/render/ViewCull'
import { seaEdges, tileRects } from '../../../src/plugins/terrain/gen'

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
  it('turns with the camera', () => {
    const east = { ...view, fx: 1, fz: 0 }
    expect(inView(east, 64, 10, 64 + 12, 1)).toBe(false) // now sideways
    expect(inView(view, 64 + 12, 10, 64, 1)).toBe(false)
  })
  it('fits the shadow map to the picture, up to a limit', () => {
    expect(shadowHalf(view, 4, 60)).toBe(16)
    expect(shadowHalf({ ...view, halfW: 500 }, 4, 60)).toBe(60)
  })
})

describe('sea tiles', () => {
  it('cover exactly the same ground', () => {
    const area = (r: readonly (readonly number[])[]) => r.reduce((s, [x0, z0, x1, z1]) => s + (x1! - x0!) * (z1! - z0!), 0)
    const rects: Array<[number, number, number, number, number]> = [
      [-24, -24, 152, 0, 1],
      [0, 0, 100, 50, 4],
    ]
    const tiles = tileRects(rects, 16)
    expect(area(tiles)).toBe(area(rects))
    expect(tiles.every(([x0, z0, x1, z1, c]) => x1 - x0 <= 16 * c! && z1 - z0 <= 16 * c!)).toBe(true)
  })
})

it('releases portrait clipping throughout a pullback instead of cutting the foreground until the last frame', () => {
  expect(shotNear(12, 3, 1)).toBe(9)
  expect(shotNear(12, 3, 0.68359375)).toBeLessThan(7)
  expect(shotNear(12, 3, 0.001)).toBeCloseTo(0.96, 1)
  expect(shotNear(12, 200, 0.68359375)).toBeLessThan(1)
})

it('keeps foreground ground in front of the near plane on every frame leaving the editor', () => {
  for (const yaw of [0, 90, 180, 270])
    for (const zoom of [1, 2.1]) {
      const camera = new IsoCamera(EngineConfigSchema.parse({}).camera)
      camera.zoomOverride = zoom
      Object.assign(camera.shot, { zoom: 8, clip: 3, pitch: 14, yaw })
      camera.cut(true, 1)
      camera.update(1)
      expect(camera.shotWeight).toBe(1)
      camera.cut(false, 1)
      for (let n = 0; n < 61; n++) {
        camera.update(1 / 60)
        expect(camera.camera.near).toBeLessThanOrEqual(Math.max(0.4, camera.viewDistance * 0.08))
      }
      expect(camera.shotWeight).toBe(0)
    }
})

it('stitches the coarser sea grid to every fine sample along a curved edge', () => {
  for (const [radius, cell, fine] of [
    [1, 1, 1 / 3],
    [24, 2, 1],
    [64, 4, 2],
    [160, 16, 4],
  ] as const) {
    const off = 1 / 6
    const edge = seaEdges(128, 128, off, 1 / 3)
    const pos: number[] = [],
      uv: number[] = [],
      indices: number[] = []
    surfaceQuad(pos, uv, indices, off, off - radius - cell, off + cell, off - radius, 0, edge)
    const xs = uv.filter((_, i) => i % 2 === 0 && uv[i + 1] === off - radius).sort((a, b) => a - b)
    expect(xs).toHaveLength(cell / fine + 1)
    xs.forEach((x, i) => expect(x).toBeCloseTo(off + i * fine))
    expect(Math.max(...indices)).toBeLessThan(pos.length / 3)
  }
})
