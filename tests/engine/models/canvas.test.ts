/** Things of stretched cloth: whole sheets, faces and normals turned outward, colours by strip, the tents of the game. */
import { readFileSync } from 'node:fs'
import JSON5 from 'json5'
import { describe, expect, it } from 'vitest'
import { buildCanvas, CanvasSchema, type Canvas } from '../../../src/engine/models/canvas'
import { ModelDefSchema } from '../../../src/engine/models/defs'
import type { GeometryData } from '../../../src/engine/models/voxelModel'
import { HARD_SURFACES } from '../../../src/engine/render/hardSurfaces'

const sheet: Canvas = CanvasSchema.parse({
  sheets: [
    {
      strips: 'ab',
      // hung facing +z
      corners: [
        [0, 10, 0],
        [8, 10, 0],
        [8, 0, 0],
        [0, 0, 0],
      ],
      sag: [0, 0, 1],
    },
  ],
})

/** Every triangle turned the way its corners' normals point (the share that is not). */
function flipped(d: GeometryData): number {
  let bad = 0
  for (let i = 0; i < d.index.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => d.position.slice(d.index[i + k]! * 3, d.index[i + k]! * 3 + 3))
    const e = [0, 1, 2].map((k) => b![k]! - a![k]!)
    const f = [0, 1, 2].map((k) => c![k]! - a![k]!)
    const n = [e[1]! * f[2]! - e[2]! * f[1]!, e[2]! * f[0]! - e[0]! * f[2]!, e[0]! * f[1]! - e[1]! * f[0]!]
    if (Math.hypot(...n) < 1e-6) continue
    let dot = 0
    for (let k = 0; k < 3; k++) for (let v = 0; v < 3; v++) dot += n[k]! * d.normal[d.index[i + v]! * 3 + k]!
    if (dot < 0) bad++
  }
  return bad
}

describe('stretched canvas', () => {
  it('hangs a sheet between its corners, its middle sagging, each strip in its own colour', () => {
    const d = buildCanvas(sheet, ['a', 'b'], [0, 0, 0])
    expect(flipped(d)).toBe(0)
    expect(new Set(d.colorIndex)).toEqual(new Set([1, 2]))
    expect(new Set(d.kind)).toEqual(new Set([HARD_SURFACES.cloth]))
    const z = d.position.filter((_, i) => i % 3 === 2)
    expect(Math.max(...z)).toBeGreaterThan(1)
    // the strips are sewn together where they meet, and only there
    d.seam!.forEach((s, i) => s > 0 && expect(d.position[i * 3]!).toBeCloseTo(4, 1))
    expect(d.seam!.some((s) => s > 0)).toBe(true)
  })

  it('makes round rods of wood or rope, closed at both ends', () => {
    const rods = CanvasSchema.parse({
      rods: [
        { key: 'a', from: [0, 0, 0], to: [0, 10, 0], radius: 1 },
        { key: 'b', rope: true, from: [3, 0, 0], to: [9, 4, 2], radius: [0.5, 0.2] },
      ],
    })
    const d = buildCanvas(rods, ['a', 'b'], [0, 0, 0])
    expect(flipped(d)).toBe(0)
    d.colorIndex.forEach((c, i) => expect(d.kind![i]).toBe(c === 1 ? HARD_SURFACES['wood-x'] : HARD_SURFACES.cloth))
    for (let i = 0; i < d.normal.length; i += 3) expect(Math.hypot(d.normal[i]!, d.normal[i + 1]!, d.normal[i + 2]!)).toBeCloseTo(1, 5)
  })

  it.each([
    ['house', 'house:tent'],
    ['villagers', 'villagers:tent'],
  ])('%s: %s is sewn of colours it has, right side out, within its size', (pack, id) => {
    const models = JSON5.parse(readFileSync(`content/${pack}/models.json5`, 'utf8')) as Array<{ id: string }>
    const def = ModelDefSchema.parse(models.find((m) => m.id === id))
    const chars = Object.keys(def.palette)
    const d = buildCanvas(def.canvas!, chars, [0, 0, 0])
    expect(Math.min(...d.colorIndex)).toBeGreaterThan(0)
    expect(flipped(d) / (d.index.length / 3)).toBeLessThan(0.01)
    expect(d.index.length / 3).toBeLessThan(10000)
    const [w, depth] = [def.layers![0]![0]!.length, def.layers![0]!.length]
    for (let i = 0; i < d.position.length; i += 3) {
      expect(d.position[i]!).toBeGreaterThan(-2)
      expect(d.position[i]!).toBeLessThan(w + 2)
      expect(d.position[i + 2]!).toBeGreaterThan(-2)
      expect(d.position[i + 2]!).toBeLessThan(depth + 2)
    }
  })
})
