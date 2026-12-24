import { describe, expect, it } from 'vitest'
import { EngineConfigSchema } from '../../../src/engine/engineConfig'
import { IsoCamera, miniatureDistance, shotNear } from '../../../src/engine/render/IsoCamera'

describe('how near the camera stands and where its picture begins', () => {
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

  it('computes narrow-FOV miniature perspective distance matching ortho framing at focus plane', () => {
    const halfH = 4
    const fov = 22
    const dist = miniatureDistance(halfH, fov)
    const reconstructedHalfH = dist * Math.tan((fov * Math.PI) / 180 / 2)
    expect(reconstructedHalfH).toBeCloseTo(halfH, 5)
    expect(dist).toBeGreaterThan(15)
  })
})
