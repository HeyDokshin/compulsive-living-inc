import { describe, expect, it } from 'vitest'
import { clearest } from '../../../src/plugins/cutscene/clearView'
import { angleDiff, cheatTo, shotFor, standOff, type ShotInput } from '../../../src/plugins/cutscene/shot'

const cfg = { zoom: 7, fit: 2, pitch: 15, focus: 1, aspect: 1.3, raise: 0.45, raiseLow: 0.24, steep: 0.45, clipMargin: 0.9 }
const lens = { half: 12, spread: Math.tan((11 * Math.PI) / 180) }
const base: ShotInput = { px: 0, py: 8, pz: 0, nx: 2, ny: 8, nz: 0, viewYaw: 45, flip: false, turn: 0, aspect: 16 / 9, low: false, lens, cfg }
/** Unit vector from the shot's focus to the camera. */
const camDir = (yaw: number) => [Math.sin((yaw * Math.PI) / 180), Math.cos((yaw * Math.PI) / 180)] as const

const ways = { sides: [0, 15, -15, 30, -30], aside: 0.8, climb: 1, steeper: 0.4 }

describe('conversation close-up', () => {
  it('looks midway between the two, at the height it is told', () => {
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

  it('keeps both faces over the words when one sits or stands higher', () => {
    const level = { ...shotFor(base) }
    const high = { ...shotFor({ ...base, ny: 8.8 }) }
    // (the lower one is no lower in the picture than on level ground, and the higher one still fits)
    expect((8 - high.y) * high.zoom).toBeGreaterThanOrEqual((8 - level.y) * level.zoom - 0.4)
    expect((8.8 + 1.7 - high.y) * high.zoom).toBeLessThan(lens.half)
  })

  it('from higher up looks at the same two from as near, and cuts nothing of the ground before them', () => {
    const usual = { ...shotFor(base) }
    const high = { ...shotFor({ ...base, above: 8 }) }
    expect(high.pitch - usual.pitch).toBeCloseTo(8)
    expect([high.x, high.y, high.z, high.zoom, high.yaw]).toEqual([usual.x, usual.y, usual.z, usual.zoom, usual.yaw])
    expect(high.clip).toBeLessThanOrEqual(usual.clip)
  })

  it('widens when they stand far apart', () => {
    expect(shotFor(base).zoom).toBeCloseTo(7)
    expect(shotFor({ ...base, nx: 4 }).zoom).toBeCloseTo(3.5)
  })

  it('widens on a screen narrower than the shot is composed for (a phone held upright)', () => {
    expect(shotFor({ ...base, aspect: 1.3 }).zoom).toBeCloseTo(7)
    expect(shotFor({ ...base, aspect: 0.65 }).zoom).toBeCloseTo(3.5)
  })

  it('lifts the faces on a phone, off the answers under them', () => {
    const high = (aspect: number, low = false) => {
      const s = shotFor({ ...base, aspect, low })
      return ((base.py + 1.4 - s.y) * s.zoom) / lens.half // 0 — the middle of the picture, 1 — its upper edge
    }
    expect(high(0.46)).toBeGreaterThan(0.3)
    expect(high(0.46)).toBeLessThan(0.7)
    expect(high(1.3)).toBeCloseTo(high(1.8))
    // (higher still where many answers leave less over them: in the middle of it)
    const crowded = shotFor({ ...base, aspect: 0.46, free: { from: 0.1, to: 0.3 } })
    expect(((base.py + cfg.focus - crowded.y) * crowded.zoom) / lens.half).toBeCloseTo(0.6)
    expect(shotFor({ ...base, free: { from: 0.1, to: 0.3 } }).y).toBeCloseTo(shotFor(base).y)
    // (and on one that lies on its side)
    expect(high(2.16, true)).toBeGreaterThan(high(2.16) + 0.2)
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
      }
    }
  })

  it('does not cut into the ground before their feet, near or far apart, on a wide screen or an upright phone', () => {
    const p = (cfg.pitch * Math.PI) / 180
    for (const nx of [0.8, cfg.fit, 3, 4, 6])
      for (const aspect of [16 / 9, 0.5]) {
        const s = shotFor({ ...base, nx, aspect })
        const dist = lens.half / s.zoom / lens.spread
        // the lower edge of the picture where the cut is, over the ground
        const edge = s.y - base.py + s.clip * Math.sin(p) - (dist - s.clip) * lens.spread * Math.cos(p)
        expect(edge).toBeGreaterThan(0)
      }
  })

  it('turns both to it until they are seen at three quarters: never a back, on whichever side it stands', () => {
    const [facing, most] = [0.42, 1.43]
    for (let yaw = 0; yaw < 6.3; yaw += 0.35)
      for (const aside of [-0.52, 0, 0.52]) {
        // the two face each other square to the camera, which has gone `aside` round them
        for (const way of [Math.PI / 2, -Math.PI / 2]) {
          const rot = cheatTo(yaw + way, yaw + aside, facing, most)
          expect(Math.abs(Math.atan2(Math.sin(rot - yaw - aside), Math.cos(rot - yaw - aside)))).toBeLessThan(0.7)
        }
      }
    // someone who faces it anyway stays so
    expect(cheatTo(0.2, 0, facing, most)).toBeCloseTo(0.2)
  })

  it('goes where nothing is in the way: straight from the near side, a little round, or from the far one', () => {
    const pick = (hidden: (yaw: number) => number) => {
      const i = { ...base }
      clearest(i, ways, [0], shotFor, (s) => hidden(angleDiff(s.yaw, 0)))
      return { flip: i.flip, turn: i.turn }
    }
    expect(pick(() => 0)).toEqual({ flip: false, turn: 0 })
    // a trunk before one of them, seen only from about straight on
    expect(pick((yaw) => (Math.abs(yaw) < 10 ? 5 : 0))).toEqual({ flip: false, turn: 15 })
    // a wall all along the near side
    expect(pick((yaw) => (Math.abs(yaw) < 90 ? 20 : 0))).toEqual({ flip: true, turn: 0 })
    // a twig is no reason to go anywhere
    expect(pick((yaw) => (yaw === 0 ? 0.1 : 0))).toEqual({ flip: false, turn: 0 })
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
