import { describe, expect, it } from 'vitest'
import { PerspectiveCamera, Vector3 } from 'three'
import { aimHorizon } from '../../../src/engine/render/horizon'
import { miniatureDistance } from '../../../src/engine/render/IsoCamera'
import { bodyHeight, towards, wayAcross } from '../../../src/engine/render/skyBodies'

const FOV = 22
const CURVE = 0.02
const forward = { x: 0, y: -1 }
/** The island's camera over (0, 0): the sea is `down` blocks under what it looks at. */
const view = (pitch: number, zoom: number, down = 2) => {
  const camera = new PerspectiveCamera(FOV, 16 / 9, 0.5, 600)
  const far = miniatureDistance(12 / zoom, FOV)
  const p = (pitch * Math.PI) / 180
  camera.position.set(0, down + far * Math.sin(p), far * Math.cos(p))
  camera.lookAt(0, down, 0)
  camera.updateMatrixWorld()
  return camera
}
const aim = (camera: PerspectiveCamera, curve = CURVE) => aimHorizon({ slope: 0, angle: 0, row: 0 }, camera, { x: 0, z: 0 }, forward, 0, curve)
/** Where a point of the rolled sea `ahead` of the crest is drawn (a share of the picture's height). */
const rowOf = (camera: PerspectiveCamera, ahead: number) => (new Vector3(0, -CURVE * ahead * ahead, -ahead).project(camera).y + 1) / 2

describe('the drawn horizon', () => {
  it('is the highest row the rolled sea reaches, at any pitch and zoom', () => {
    for (const pitch of [6, 14, 24, 26, 30, 36, 44])
      for (const zoom of [1.8, 3, 4.6, 5.8]) {
        const camera = view(pitch, zoom)
        let top = -Infinity
        for (let s = 0; s < 120; s += 0.05) top = Math.max(top, rowOf(camera, s))
        expect(aim(camera).row, `pitch ${pitch}, zoom ${zoom}`).toBeCloseTo(top, 3)
      }
  })

  it('leaves a strip of sky in the usual view, and none when looking down', () => {
    for (const zoom of [1.8, 4.6, 5.8]) {
      const { row, slope } = aim(view(30, zoom))
      expect(slope).toBeLessThan(-0.3)
      expect(row).toBeGreaterThan(0.5)
      expect(row).toBeLessThan(0.95)
      expect(aim(view(60, zoom)).row).toBeGreaterThan(1)
    }
  })

  it('is level where the world does not roll', () => {
    const { angle, row } = aim(view(6, 2), 0)
    expect(angle).toBe(0)
    expect(row).toBeGreaterThan(0.5)
    expect(aim(view(44, 2), 0).row).toBeGreaterThan(1)
  })
})

describe('the sun and the moon in the sky', () => {
  it('rise from the sea and sink into it, each by its half of the day', () => {
    expect(wayAcross(6, false)).toBe(0)
    expect(wayAcross(12, false)).toBe(0.5)
    expect(wayAcross(18, false)).toBe(1)
    expect(wayAcross(5.4, false)).toBeCloseTo(-0.05)
    expect(wayAcross(0, true)).toBe(0.5)
    expect(bodyHeight(0.5, 12)).toBeCloseTo((12 * Math.PI) / 180)
    expect(bodyHeight(-0.05, 12)).toBeLessThan(0)
    expect(bodyHeight(1.2, 12)).toBeLessThan(0)
  })

  it('stand as high over the drawn horizon as they are, and are not seen from behind', () => {
    const at = new Vector3()
    // (180 degrees: straight ahead of a camera that looks along −z)
    expect(towards(at, 180, 0.1, -0.5, forward)).toBe(true)
    expect(Math.atan2(at.y, -at.z)).toBeCloseTo(-0.4)
    expect(towards(at, 195, 0, -0.5, forward)).toBe(true)
    // the horizon is one row across the picture
    expect(at.y / -at.z).toBeCloseTo(Math.tan(-0.5))
    expect(towards(at, 0, 0.1, -0.5, forward)).toBe(false)
  })
})
