/**
 * Patches on the real bodies: each lies whole on what one sees from there, facing the one who looks, and no other part of
 * the body has the same place in the picture (it would have a patch, too).
 */
import { afterAll, expect, it, vi } from 'vitest'
import type { BufferGeometry } from 'three'
import { PATCHES, type Patch } from '../../../src/engine/models/defs'
import { cast } from '../../helpers/cast'
import { modelsOf } from '../../helpers/models'

afterAll(() => void vi.unstubAllGlobals())

const SEWN = ['player', 'villagers'].flatMap(modelsOf).filter((m) => m.skinned?.patches)
/** Cells to a side of the patch it is looked at by; texels to a side of the picture, coarsely. */
const CELLS = 14
const TEXELS = 512

type Point = readonly [number, number]
/** Calls `on` for the middles of the cells of a grid that a triangle covers, with its shares of the corners. */
function cover([a, b, c]: readonly [Point, Point, Point], size: number, on: (x: number, y: number, of: readonly [number, number, number]) => void) {
  const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
  if (Math.abs(area) < 1e-9) return
  const range = (k: 0 | 1) => [Math.max(0, Math.floor(Math.min(a[k], b[k], c[k]))), Math.min(size - 1, Math.ceil(Math.max(a[k], b[k], c[k])))] as const
  const [x0, x1] = range(0)
  const [y0, y1] = range(1)
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const [px, py] = [x + 0.5, y + 0.5]
      const v = ((px - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (py - a[1])) / area
      const w = ((b[0] - a[0]) * (py - a[1]) - (px - a[0]) * (b[1] - a[1])) / area
      if (v >= 0 && w >= 0 && v + w <= 1) on(x, y, [1 - v - w, v, w])
    }
}

/** How much of a patch lies on the outside of the body, and how much of its place in the picture is of something else too. */
function lies(geometry: BufferGeometry, [mx, my, half]: readonly [number, number, number], patch: Patch) {
  const side = patch === 'chestPatch' ? 1 : -1
  const { position, normal, uv } = geometry.attributes as Record<string, BufferGeometry['attributes'][string]>
  const index = geometry.index!
  const cells = Array.from({ length: CELLS ** 2 }, () => ({ far: -Infinity, faces: false }))
  /** By the texel: 1, of the patch; 2, of what is not near it; 3, of both. */
  const texels = new Uint8Array(TEXELS ** 2)
  for (let t = 0; t < index.count; t += 3) {
    const at = [0, 1, 2].map((k) => index.getX(t + k)) as [number, number, number]
    const mix = (of: readonly number[], get: (i: number) => number) => of.reduce((sum, share, k) => sum + share * get(at[k]!), 0)
    const flat = at.map((i) => [((position!.getX(i) - mx) / half + 1) * (CELLS / 2), ((position!.getY(i) - my) / half + 1) * (CELLS / 2)] as const)
    cover(flat as unknown as [Point, Point, Point], CELLS, (x, y, of) => {
      const cell = cells[y * CELLS + x]!
      const far = side * mix(of, (i) => position!.getZ(i))
      if (far <= cell.far) return
      Object.assign(cell, { far, faces: far > 0 && side * mix(of, (i) => normal!.getZ(i)) > 0.2 })
    })
    const spread = at.map((i) => [uv!.getX(i) * TEXELS, uv!.getY(i) * TEXELS] as const)
    cover(spread as unknown as [Point, Point, Point], TEXELS, (x, y, of) => {
      const off = Math.max(Math.abs(mix(of, (i) => position!.getX(i)) - mx), Math.abs(mix(of, (i) => position!.getY(i)) - my))
      const here = side * mix(of, (i) => position!.getZ(i)) > 0 && side * mix(of, (i) => normal!.getZ(i)) > 0.2
      if (here && off < half) texels[y * TEXELS + x]! |= 1
      else if (!here || off > half * 1.3) texels[y * TEXELS + x]! |= 2
    })
  }
  // (the corners are round)
  const inside = cells.filter((_, i) => Math.hypot((i % CELLS) - (CELLS - 1) / 2, Math.floor(i / CELLS) - (CELLS - 1) / 2) < CELLS * 0.6)
  const of = (n: number) => texels.reduce((sum, v) => sum + Number(v === n), 0)
  return { on: inside.filter((c) => c.faces).length / inside.length, shared: of(3) / (of(1) + of(3)), texels: of(1) }
}

it('every place for a patch is whole, faces the one who looks, and is nowhere else in the picture', async () => {
  expect(SEWN.length).toBeGreaterThan(10)
  for (const light of [false, true])
    for (const { id, skin } of await cast(
      SEWN.map((m) => m.id),
      light,
    ))
      for (const patch of PATCHES) {
        const at = SEWN.find((m) => m.id === id)!.skinned!.patches![patch]
        if (!at) continue
        const name = `${id} ${patch}${light ? ', light' : ''}`
        const { on, shared, texels } = lies(skin.geometry, at, patch)
        expect(on, name).toBeGreaterThan(0.97)
        expect(shared, name).toBeLessThan(0.03)
        expect(texels, name).toBeGreaterThan(200)
      }
}, 120_000)
