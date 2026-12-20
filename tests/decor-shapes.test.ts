import { it, expect } from 'vitest'
import JSON5 from 'json5'
import { readFileSync } from 'node:fs'
import { ModelDefSchema } from '../src/engine/models/defs'
import { buildSdfGeometry } from '../src/engine/models/sdfBody'

const defs = ModelDefSchema.array().parse(JSON5.parse(readFileSync('content/decor/models.json5', 'utf8')))
/** How far a smooth shape may swell past the room its voxels take (voxels). */
const SWELL = 0.8

it('shapes every voxel piece of decor smoothly, inside the room its voxels take and in its colours', () => {
  const pieces = defs.filter((d) => d.layers)
  expect(pieces.length).toBeGreaterThan(25)
  for (const d of pieces) {
    expect(d.sdf, d.id).toBeTruthy()
    for (const s of d.sdf!.shapes) expect(d.palette[s.key], `${d.id} ${s.key}`).toBeTruthy()
    const g = buildSdfGeometry(d.sdf!, d.palette, [0, 0, 0])
    expect(g.position.length, d.id).toBeGreaterThan(600)
    // layers: bottom → top, rows back → front, characters left → right
    const size = [d.layers![0]![0]!.length, d.layers!.length, d.layers![0]!.length]
    for (let a = 0; a < 3; a++) {
      expect(g.min[a], `${d.id} min ${a}`).toBeGreaterThanOrEqual(-SWELL)
      expect(g.max[a], `${d.id} max ${a}`).toBeLessThanOrEqual(size[a]! + SWELL)
    }
    // (a piece keeps its parts apart by colour: at least three of them, or all it has)
    expect(new Set(g.colorIndex).size, d.id).toBeGreaterThanOrEqual(Math.min(3, Object.keys(d.palette).length))
  }
})
