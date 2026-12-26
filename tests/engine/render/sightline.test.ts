import { describe, expect, it } from 'vitest'
import { EngineConfigSchema } from '../../../src/engine/engineConfig'
import { IsoCamera } from '../../../src/engine/render/IsoCamera'
import { Sightline } from '../../../src/engine/render/Sightline'
import { spring } from '../../../src/engine/render/spring'
import type { Entity } from '../../../src/engine/types'

describe('what stands between the camera and who it follows', () => {
  const line = new Sightline()
  line.share = 1
  line.time = 0.2
  line.aim({ x: 0, y: 1, z: 0 }, { x: 8, y: 6, z: 8 }, 1 / 60)

  it('opens a crown in the way, and leaves one beside, behind, too low or further than the camera', () => {
    expect(line.hides(2, 0, 2, 1.5, 4.3)).toBe(1)
    expect(line.hides(4, 0, 0, 1.5, 4.3)).toBe(0)
    expect(line.hides(-2, 0, -2, 1.5, 4.3)).toBe(0)
    expect(line.hides(1, 0, 1, 0.4, 0.8)).toBe(0)
    expect(line.hides(7, 0, 7, 1.5, 3)).toBe(0)
    expect(line.hides(12, 0, 12, 1.5, 9)).toBe(0)
  })

  it('opens and closes little by little', () => {
    const e: Entity = {}
    let was = 0
    for (let i = 0; i < 30; i++) {
      const now = line.thin(e, 2, 0, 2, 1.5, 4.3)
      expect(now - was).toBeLessThan(0.1)
      was = now
    }
    expect(was).toBe(1)
    expect(line.thin(e, 9, 0, -9, 1.5, 4.3)).toBeGreaterThan(0.85)
  })
})

describe('a filmed scene', () => {
  const line = (clear: number) => {
    const cfg = EngineConfigSchema.parse({}).camera
    const iso = new IsoCamera(cfg)
    const shot = iso.take(0)
    shot.target.set(0, 1, 0)
    shot.clear = clear
    for (let i = 0; i < 4; i++) iso.update(1)
    const l = new Sightline()
    l.watch(iso, cfg, 1 / 60)
    const k = 3 / Math.hypot(iso.eye.x, iso.eye.z)
    const [x, z] = [iso.eye.x * k, iso.eye.z * k]
    // (what stands `off` to the side of the middle between the two)
    return (off: number) => l.share * l.hides(x + (z / 3) * off, 0, z - (x / 3) * off, 0.5, 5)
  }

  it('opens the crowns before both who are in it, not before the middle alone', () => {
    const hides = line(1)
    expect(hides(0)).toBeGreaterThan(0.5)
    expect(hides(1)).toBeGreaterThan(0.5)
    expect(hides(2.5)).toBe(0)
  })

  it('…only when it asks for it', () => expect(line(0)(0)).toBe(0))
})

describe('the camera behind a building', () => {
  const camera = (roof: (x: number, z: number) => number) => {
    const iso = new IsoCamera(EngineConfigSchema.parse({}).camera)
    iso.groundAt = () => 0
    iso.roofAt = roof
    return iso
  }
  const run = (iso: IsoCamera, seconds: number) => {
    const pitch: number[] = []
    for (let i = 0; i < seconds * 60; i++) {
      iso.update(1 / 60)
      pitch.push(iso.viewPitch)
    }
    return pitch
  }

  it('rises softly to look over it, and comes back down', () => {
    let house = true
    const iso = camera((x, z) => (house && x > 2 && z > 2 && x < 7 && z < 7 ? 5 : 0))
    const up = run(iso, 3)
    expect(up.at(-1)).toBeGreaterThan(50)
    expect(up.at(-1)).toBeLessThanOrEqual(74)
    for (let i = 1; i < up.length; i++) expect(Math.abs(up[i]! - up[i - 1]!)).toBeLessThan(2)
    house = false
    expect(run(iso, 3).at(-1)).toBeCloseTo(30, 1)
  })

  it('stays as it is on open ground and in a room', () => {
    expect(
      run(
        camera(() => 0),
        1,
      ).at(-1),
    ).toBe(30)
    const inside = camera(() => 9)
    inside.level = true
    expect(run(inside, 1).at(-1)).toBe(30)
  })
})

describe('the spring', () => {
  it('comes out the same at any frame rate and never swings past', () => {
    const ends = [30, 60, 144].map((hz) => {
      const s = { x: 0, v: 0 }
      for (let i = 0; i < hz / 2; i++) {
        spring(s, 1, 0.2, 1 / hz)
        expect(s.x).toBeLessThanOrEqual(1)
      }
      return s.x
    })
    expect(ends[0]).toBeCloseTo(ends[1]!, 6)
    expect(ends[1]).toBeCloseTo(ends[2]!, 6)
  })
})
