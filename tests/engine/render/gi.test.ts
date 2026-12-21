import { describe, expect, it } from 'vitest'
import { GiBaker, sphereDirections, type GiBox, type GiParams, type GiWorld } from '../../../src/engine/render/gi/irradiance'

const P: GiParams = { cell: 1, rays: 64, reach: 12, above: 3, range: 1 }
const GRASS = 1
const STONE = 2

/** A flat world of grass, one block thick, with whatever `edit` adds. */
function world(sx: number, sy: number, sz: number, edit?: (set: (x: number, y: number, z: number, b: number) => void) => void, boxes: GiBox[] = []): GiWorld {
  const vol = new Uint16Array(sx * sy * sz)
  const set = (x: number, y: number, z: number, b: number) => (vol[x + z * sx + y * sx * sz] = b)
  for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++) set(x, 0, z, GRASS)
  edit?.(set)
  return {
    vol,
    sx,
    sy,
    sz,
    solid: new Uint8Array([0, 1, 1]),
    topColor: new Float32Array([0, 0, 0, 0.1, 0.6, 0.1, 0.8, 0.8, 0.8]),
    sideColor: new Float32Array([0, 0, 0, 0.3, 0.2, 0.1, 0.8, 0.8, 0.8]),
    boxes,
    boxColor: [0.5, 0.5, 0.5],
  }
}

/** Probe (rgb bounce, sky) at a block of the grid. */
function probe(v: ReturnType<GiBaker['bake']>, x: number, y: number, z: number): [number, number, number, number] {
  const i = (Math.floor(x / v.cell[0]) + (y - v.origin[1]) * v.nx + Math.floor(z / v.cell[2]) * v.nx * v.ny) * 4
  return [v.data[i]! / 255, v.data[i + 1]! / 255, v.data[i + 2]! / 255, v.data[i + 3]! / 255]
}

const NOON: [number, number, number] = [0, 1, 0]

describe('irradiance probes', () => {
  it('spreads directions evenly over the sphere', () => {
    const d = sphereDirections(256)
    let up = 0
    let sum = 0
    for (let i = 0; i < 256; i++) {
      expect(Math.hypot(d[i * 3]!, d[i * 3 + 1]!, d[i * 3 + 2]!)).toBeCloseTo(1, 5)
      if (d[i * 3 + 1]! > 0) up++
      sum += d[i * 3]!
    }
    expect(up).toBe(128)
    expect(Math.abs(sum)).toBeLessThan(1)
  })

  it('over open grass at noon: most of the sky, and a green bounce', () => {
    const v = new GiBaker(world(24, 8, 24)).bake(NOON, P)
    const [r, g, b, sky] = probe(v, 12, 1, 12)
    expect(sky).toBeGreaterThan(0.7)
    expect(g).toBeGreaterThan(r * 3)
    expect(g).toBeGreaterThan(b * 3)
  })

  it('at the bottom of a pit: less sky than on open ground', () => {
    const w = world(24, 10, 24, (set) => {
      for (let y = 1; y < 6; y++)
        for (let z = 6; z < 18; z++) for (let x = 6; x < 18; x++) if (Math.abs(x - 12) > 0 || Math.abs(z - 12) > 0) set(x, y, z, STONE)
    })
    const v = new GiBaker(w).bake(NOON, P)
    const pit = probe(v, 12, 1, 12)[3]
    const open = probe(v, 2, 1, 2)[3]
    expect(pit).toBeLessThan(open * 0.5)
  })

  it('a box (a house) blocks the sky like a wall of blocks', () => {
    const house: GiBox = { x0: 10, y0: 1, z0: 13, x1: 14, y1: 5, z1: 17 }
    const without = new GiBaker(world(24, 8, 24)).bake(NOON, P)
    const withBox = new GiBaker(world(24, 8, 24, undefined, [house])).bake(NOON, P)
    expect(probe(withBox, 12, 1, 12)[3]).toBeLessThan(probe(without, 12, 1, 12)[3] - 0.05)
  })

  it('no bounce at night; the sky seen stays', () => {
    const day = new GiBaker(world(16, 6, 16)).bake(NOON, P)
    const night = new GiBaker(world(16, 6, 16)).bake([0, -1, 0], P)
    const n = probe(night, 8, 1, 8)
    expect(n[0] + n[1] + n[2]).toBe(0)
    expect(n[3]).toBeCloseTo(probe(day, 8, 1, 8)[3], 5)
  })

  it('ground in the shade bounces nothing', () => {
    // a roof over a patch of grass: under it the grass is not sunlit
    const w = world(24, 8, 24, (set) => {
      for (let z = 4; z < 20; z++) for (let x = 4; x < 20; x++) set(x, 4, z, STONE)
    })
    const v = new GiBaker(w).bake(NOON, P)
    expect(probe(v, 12, 1, 12)[1]).toBeLessThan(probe(new GiBaker(world(24, 8, 24)).bake(NOON, P), 12, 1, 12)[1] * 0.3)
  })

  it('probes inside the ground borrow from their open neighbours', () => {
    const v = new GiBaker(world(16, 6, 16)).bake(NOON, P)
    // the grid starts a layer under the lowest open ground: that layer is the grass itself
    expect(v.origin[1]).toBe(0)
    expect(probe(v, 8, 0, 8)[3]).toBeGreaterThan(0.5)
  })

  it('covers the island across and stops a few layers over the highest block', () => {
    const w = world(20, 16, 12, (set) => set(3, 5, 3, STONE))
    const v = new GiBaker(w).bake(NOON, { ...P, cell: 2 })
    expect([v.nx, v.nz]).toEqual([10, 6])
    expect(v.origin[1] + v.ny).toBe(5 + 1 + P.above)
    expect(v.data.length).toBe(v.nx * v.ny * v.nz * 4)
  })

  it('the same world bakes the same', () => {
    const a = new GiBaker(world(16, 6, 16)).bake([0.4, 0.8, 0.2], P)
    const b = new GiBaker(world(16, 6, 16)).bake([0.4, 0.8, 0.2], P)
    expect(a.data).toEqual(b.data)
  })
})
