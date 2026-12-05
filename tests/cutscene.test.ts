import { describe, expect, it } from 'vitest'
import { angleDiff, shotFor, standOff, type ShotInput } from '../src/plugins/cutscene/shot'

const cfg = { zoom: 7, fit: 2, pitch: 15, overShoulder: 30, leanSpeaker: 0.15, eyeHeight: 1, clearance: 0.9, aspect: 1.3, clip: 2.2, clipMargin: 0.9 }
const base: ShotInput = { px: 0, py: 8, pz: 0, nx: 2, ny: 8, nz: 0, speaking: true, viewYaw: 45, flip: false, aspect: 16 / 9, cfg }
/** Unit vector from the shot's focus to the camera. */
const camDir = (yaw: number) => [Math.sin((yaw * Math.PI) / 180), Math.cos((yaw * Math.PI) / 180)] as const

describe('conversation close-up', () => {
  it('looks between the two, leaning to the speaker, at face height', () => {
    const s = shotFor(base)
    expect(s.x).toBeCloseTo(1.3)
    expect(s.y).toBeCloseTo(9)
    expect(shotFor({ ...base, speaking: false }).x).toBeCloseTo(0.7)
  })

  it('films from the side nearest the current view, over the listener', () => {
    // they stand along x: the side views look along z; the camera was at +z (yaw 45)
    const them = { ...shotFor(base) } // shotFor reuses its result
    const [cx, cz] = camDir(them.yaw)
    expect(cz).toBeGreaterThan(0.5) // stays on the +z side
    expect(cx).toBeLessThan(0) // swung behind the player (at -x) while the other speaks
    const you = { ...shotFor({ ...base, speaking: false }) }
    expect(camDir(you.yaw)[0]).toBeGreaterThan(0) // behind the other one while the player answers
    expect(Math.abs(angleDiff(them.yaw, you.yaw))).toBeCloseTo(60)
    // from the other side if the camera was there
    expect(camDir(shotFor({ ...base, viewYaw: 225 }).yaw)[1]).toBeLessThan(-0.5)
    // or from the other side when that one is blocked
    expect(camDir(shotFor({ ...base, flip: true }).yaw)[1]).toBeLessThan(-0.5)
  })

  it('turns less when they stand close, so one head never hides the other face', () => {
    const close = shotFor({ ...base, nx: 1 }).yaw
    const side = 0 // camera at +z for two standing along x
    expect(Math.abs(angleDiff(close, side))).toBeLessThanOrEqual((Math.acos(0.9) * 180) / Math.PI + 1e-6)
    expect(Math.abs(angleDiff(shotFor({ ...base, nx: 0.8 }).yaw, side))).toBe(0)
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
      for (const speaking of [true, false]) {
        const s = { ...shotFor({ ...base, nx, speaking }) }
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
