import { it, expect } from 'vitest'
import JSON5 from 'json5'
import { readFileSync } from 'node:fs'
import { ModelDefSchema } from '../src/engine/models/defs'

const defs = ModelDefSchema.array().parse(JSON5.parse(readFileSync('content/decor/models.json5', 'utf8')))
/** The four pieces made by hand as smooth shapes from the start. */
const SMOOTH = ['decor:vase', 'decor:teapot', 'decor:candle', 'decor:shell_lamp']

it('draws the decor in voxels, but for the four pieces shaped by hand', () => {
  const pieces = defs.filter((d) => d.layers)
  expect(pieces.length).toBeGreaterThan(25)
  expect(
    pieces
      .filter((d) => d.sdf)
      .map((d) => d.id)
      .sort(),
  ).toEqual([...SMOOTH].sort())
})
