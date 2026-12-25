import { describe, expect, it } from 'vitest'
import { DEFAULT_LIGHT_KEYS, sampleLight } from '../../../src/engine/render/dayCycle'
import { directLight, poolLeft, type SunLook } from '../../../src/plugins/rooms/windowSun'
import { lightDirection, windowPatch, makeParts, VERT, type Inside, type WindowRect } from '../../../src/plugins/rooms/windowLight'

/** A room 8 × 8 inside, floor at y = 0; a window in the wall z = 0 (the room is towards +z), 2 wide, from 1 to 2.5 up. */
const ROOM: Inside = { x0: 0, x1: 8, z0: 0, z1: 8, floor: 0 }
const WIN: WindowRect = { alongX: true, plane: 0, a: 3, b: 5, y0: 1, y1: 2.5, inward: [0, 1] }

const unit = (x: number, y: number, z: number): [number, number, number] => {
  const l = Math.hypot(x, y, z)
  return [x / l, y / l, z / l]
}

function patch(dir: [number, number, number], win = WIN, margin = 0) {
  const parts = makeParts()
  const n = windowPatch(win, dir, ROOM, margin, parts)
  return parts.slice(0, n).map((p) => {
    const v: Array<{ x: number; y: number; z: number; u: number; v: number; far: number }> = []
    for (let i = 0; i < p.count; i++) {
      const o = i * VERT
      v.push({ x: p.verts[o]!, y: p.verts[o + 1]!, z: p.verts[o + 2]!, u: p.verts[o + 3]!, v: p.verts[o + 4]!, far: p.verts[o + 5]! })
    }
    return { surface: p.surface, n: [p.nx, p.nz], v }
  })
}

/** Area of a part in the window's own square (u, v): the parts of one window share it out. */
const share = (v: Array<{ u: number; v: number }>) => {
  let a = 0
  for (let i = 0; i < v.length; i++) {
    const p = v[i]!
    const q = v[(i + 1) % v.length]!
    a += p.u * q.v - q.u * p.v
  }
  return Math.abs(a) / 2
}

describe('where a window’s light falls', () => {
  it('a high sun straight in: one patch on the floor, the sill’s edge nearer the wall', () => {
    // the light comes from behind the wall (−z) and from above
    const parts = patch(unit(0, 1, -1))
    expect(parts).toHaveLength(1)
    const p = parts[0]!
    expect(p.surface).toBe('floor')
    for (const v of p.v) expect(v.y).toBeCloseTo(0, 5)
    const sill = p.v.filter((v) => v.v < 0.5).map((v) => v.z)
    const top = p.v.filter((v) => v.v > 0.5).map((v) => v.z)
    // 45°: as far in as the corner is high
    expect(Math.min(...sill)).toBeCloseTo(1, 5)
    expect(Math.max(...top)).toBeCloseTo(2.5, 5)
    expect(share(p.v)).toBeCloseTo(1, 5)
    // further from the window the light has travelled further
    expect(Math.max(...p.v.map((v) => v.far))).toBeCloseTo(2.5 * Math.SQRT2, 4)
  })

  it('the patch follows the light: a sun from the left throws it to the right', () => {
    const mid = (dir: [number, number, number]) => {
      const v = patch(dir)[0]!.v
      return v.reduce((s, p) => s + p.x, 0) / v.length
    }
    expect(mid(unit(0, 1, -1))).toBeCloseTo(4, 5)
    expect(mid(unit(-1, 1, -1))).toBeGreaterThan(5)
    expect(mid(unit(1, 1, -1))).toBeLessThan(3)
  })

  it('a low sun: the patch runs to the far wall, breaks there and climbs it', () => {
    // 1 down for 6 in: the sill's light lands at z = 6, the top's would land at z = 15, beyond the wall at 8
    const parts = patch(unit(0, 1, -6))
    expect(parts.map((p) => p.surface).sort()).toEqual(['floor', 'wall'])
    const floor = parts.find((p) => p.surface === 'floor')!
    const wall = parts.find((p) => p.surface === 'wall')!
    for (const v of floor.v) {
      expect(v.y).toBeCloseTo(0, 5)
      expect(v.z).toBeLessThanOrEqual(8 + 1e-6)
    }
    for (const v of wall.v) {
      expect(v.z).toBeCloseTo(8, 5)
      expect(v.y).toBeGreaterThanOrEqual(-1e-6)
    }
    expect(wall.n).toEqual([0, -1])
    // the two share the window out between them
    expect(share(floor.v) + share(wall.v)).toBeCloseTo(1, 5)
    // and meet along the foot of the wall
    expect(Math.max(...floor.v.map((v) => v.z))).toBeCloseTo(8, 5)
    expect(Math.min(...wall.v.map((v) => v.y))).toBeCloseTo(0, 5)
  })

  it('from the side and low: the side wall takes its part too', () => {
    const parts = patch(unit(-3, 1, -1))
    const walls = parts.filter((p) => p.surface === 'wall')
    expect(walls.length).toBeGreaterThan(0)
    for (const w of walls) expect(w.n).toEqual([-1, 0])
    for (const v of walls.flatMap((p) => p.v)) expect(v.x).toBeCloseTo(8, 5)
    expect(parts.reduce((s, p) => s + share(p.v), 0)).toBeCloseTo(1, 5)
  })

  it('no light through a window the sun is behind, or from below the horizon', () => {
    expect(patch(unit(0, 1, 1))).toHaveLength(0)
    expect(patch(unit(0, -0.2, -1))).toHaveLength(0)
    expect(patch(unit(1, 1, 0))).toHaveLength(0)
  })

  it('a window in a wall along z works the same', () => {
    const side: WindowRect = { alongX: false, plane: 8, a: 3, b: 5, y0: 1, y1: 2.5, inward: [-1, 0] }
    const parts = patch(unit(1, 1, 0), side)
    expect(parts).toHaveLength(1)
    expect(Math.min(...parts[0]!.v.map((v) => v.x))).toBeCloseTo(5.5, 5)
    expect(Math.max(...parts[0]!.v.map((v) => v.x))).toBeCloseTo(7, 5)
  })

  it('a margin widens the patch beyond the window, for a soft edge', () => {
    const p = patch(unit(0, 1, -1), WIN, 0.25)[0]!
    expect(Math.min(...p.v.map((v) => v.u))).toBeCloseTo(-0.125, 5)
    expect(Math.max(...p.v.map((v) => v.u))).toBeCloseTo(1.125, 5)
    // but never below the floor's own level at the wall
    for (const v of p.v) expect(v.z).toBeGreaterThanOrEqual(-1e-6)
  })
})

describe('where the light comes from by the hour', () => {
  const at = (h: number) => {
    const d: [number, number, number] = [0, 0, 0]
    const k = lightDirection(h, 60, 180, d)
    return { d, k }
  }
  it('noon: the highest, from the noon side', () => {
    const { d, k } = at(12)
    expect(k).toBeCloseTo(1, 5)
    expect(d[1]).toBeCloseTo(Math.sin((60 * Math.PI) / 180), 5)
    // azimuth 180: from −z
    expect(d[2]).toBeLessThan(0)
    expect(Math.abs(d[0])).toBeLessThan(1e-6)
  })
  it('morning and evening: low, from opposite sides', () => {
    const am = at(8)
    const pm = at(16)
    expect(am.d[1]).toBeCloseTo(pm.d[1], 5)
    expect(am.d[1]).toBeLessThan(at(12).d[1])
    expect(am.d[0] * pm.d[0]).toBeLessThan(0)
    expect(am.k).toBeGreaterThan(0)
    expect(am.k).toBeLessThan(1)
  })
  it('at sunrise and sunset there is none; at night the moon takes the same road', () => {
    expect(at(6).k).toBeCloseTo(0, 5)
    expect(at(18).k).toBeCloseTo(0, 5)
    const night = at(24)
    expect(night.k).toBeCloseTo(1, 5)
    expect(night.d[1]).toBeGreaterThan(0)
    expect(night.d[0]).toBeCloseTo(at(12).d[0], 5)
  })
  it('the moon goes back the way the sun came: no jump at sunset or sunrise', () => {
    for (const edge of [6, 18]) for (let i = 0; i < 3; i++) expect(at(edge - 0.001).d[i]).toBeCloseTo(at(edge + 0.001).d[i]!, 2)
    for (let i = 0; i < 3; i++) expect(at(21).d[i]).toBeCloseTo(at(15).d[i]!, 5)
  })
  it('it turns the same way as the light out of doors, all day and all night', () => {
    const azimuth = (d: readonly number[]) => Math.atan2(d[0]!, d[2]!)
    const turn = (a: readonly number[], b: readonly number[]) => Math.sign(Math.sin(azimuth(b) - azimuth(a)))
    const outside = (h: number) => sampleLight(DEFAULT_LIGHT_KEYS, h, 180, 38).dir
    for (let h = 0.25; h < 24; h += 0.5) expect(turn(at(h).d, at(h + 0.1).d), `at ${h}`).toBe(turn(outside(h), outside(h + 0.1)))
  })
})

describe('how bright the sun’s patch is', () => {
  const look = { light: 0.6, pool: 0.4 } as SunLook
  it('full on a clear noon; none under a full overcast, in the rain or at the horizon', () => {
    expect(directLight(look, 1, 1, 1, 0)).toBeCloseTo(0.6, 5)
    expect(directLight(look, 1, 1, 0.4, 0)).toBe(0)
    expect(directLight(look, 1, 1, 1, 1)).toBe(0)
    expect(directLight(look, 1, 0, 1, 0)).toBe(0)
    expect(directLight(look, 1, 0.1, 1, 0)).toBeCloseTo(0.24, 5)
  })
  it('the soft pool under the window gives way to it', () => {
    expect(poolLeft(look, 0)).toBe(1)
    expect(poolLeft(look, 0.6)).toBeCloseTo(0.4, 5)
    expect(poolLeft(look, 0.3)).toBeCloseTo(0.7, 5)
  })
})
