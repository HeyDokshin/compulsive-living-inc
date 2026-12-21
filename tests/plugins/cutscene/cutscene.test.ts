import { describe, expect, it } from 'vitest'
import { angleDiff, shotFor, standOff, type ShotInput } from '../../../src/plugins/cutscene/shot'

const cfg = { zoom: 7, fit: 2, pitch: 15, eyeHeight: 1, aspect: 1.3, clip: 2.2, clipMargin: 0.9 }
const base: ShotInput = { px: 0, py: 8, pz: 0, nx: 2, ny: 8, nz: 0, viewYaw: 45, flip: false, aspect: 16 / 9, cfg }
/** Unit vector from the shot's focus to the camera. */
const camDir = (yaw: number) => [Math.sin((yaw * Math.PI) / 180), Math.cos((yaw * Math.PI) / 180)] as const

describe('conversation close-up', () => {
  it('looks midway between the two, at face height', () => {
    const s = shotFor(base)
    expect(s.x).toBeCloseTo(1)
    expect(s.y).toBeCloseTo(9)
  })

  it('films square from the side nearest the current view, or the other when that one is blocked', () => {
    // they stand along x: the side views look along z; the camera was at +z (yaw 45)
    expect(angleDiff(shotFor(base).yaw, 0)).toBeCloseTo(0)
    expect(camDir(shotFor({ ...base, viewYaw: 225 }).yaw)[1]).toBeCloseTo(-1)
    expect(camDir(shotFor({ ...base, flip: true }).yaw)[1]).toBeCloseTo(-1)
  })

  it('widens when they stand far apart', () => {
    expect(shotFor(base).zoom).toBeCloseTo(7)
    expect(shotFor({ ...base, nx: 4 }).zoom).toBeCloseTo(3.5)
  })

  it('widens on a screen narrower than the shot is composed for (a phone held upright)', () => {
    expect(shotFor({ ...base, aspect: 1.3 }).zoom).toBeCloseTo(7)
    expect(shotFor({ ...base, aspect: 0.65 }).zoom).toBeCloseTo(3.5)
  })

  it('never cuts away either of the two, however far apart they stand', () => {
    for (const nx of [1.4, 3, 6, 10]) {
      for (const flip of [true, false]) {
        const s = { ...shotFor({ ...base, nx, flip }) }
        const [cx, cz] = camDir(s.yaw)
        // how far each stands towards the camera from the focus: the cut is in front of both
        for (const [x, z] of [
          [base.px, base.pz],
          [nx, base.nz],
        ] as const)
          expect((x - s.x) * cx + (z - s.z) * cz).toBeLessThanOrEqual(s.clip - cfg.clipMargin + 1e-9)
        expect(s.clip).toBeGreaterThanOrEqual(cfg.clip)
      }
    }
  })

  it('does not cut into the ground in front of two who stand far apart', () => {
    const p = (cfg.pitch * Math.PI) / 180
    // half the picture's height for the close shot, when its lower edge just meets the ground at the cut
    const half = (cfg.eyeHeight + cfg.clip * Math.sin(p)) / Math.cos(p)
    for (const nx of [cfg.fit, 3, 4, 6]) {
      const s = shotFor({ ...base, nx })
      const edge = cfg.eyeHeight + s.clip * Math.sin(p) - ((half * cfg.zoom) / s.zoom) * Math.cos(p)
      expect(edge).toBeGreaterThanOrEqual(-1e-9)
    }
  })
})

describe('talking distance', () => {
  it('steps up to it, and back when standing on top of them', () => {
    expect(standOff(3, 1.35, 2, 0.1)).toBeCloseTo(0.2)
    expect(standOff(0.4, 1.35, 2, 0.1)).toBeCloseTo(-0.2)
    expect(standOff(1.36, 1.35, 2, 0.1)).toBe(0)
    // the last bit: no overshoot
    expect(standOff(1.45, 1.35, 2, 1)).toBeCloseTo(0.1)
    expect(standOff(1.2, 1.35, 2, 1)).toBeCloseTo(-0.15)
    // too far to be talking: nobody walks over
    expect(standOff(9, 1.35, 2, 0.1)).toBe(0)
  })

  it('ends at the distance from any start', () => {
    for (const start of [0.05, 0.7, 2.5, 5.5]) {
      let d = start
      for (let i = 0; i < 200; i++) d -= standOff(d, 1.35, 1.6, 1 / 60)
      expect(Math.abs(d - 1.35)).toBeLessThanOrEqual(0.03)
    }
  })
})
