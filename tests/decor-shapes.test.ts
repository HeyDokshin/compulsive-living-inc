import { it, expect } from 'vitest'
import JSON5 from 'json5'
import { readFileSync } from 'node:fs'
import { ModelDefSchema } from '../src/engine/models/defs'

const defs = ModelDefSchema.array().parse(JSON5.parse(readFileSync('content/decor/models.json5', 'utf8')))

it('draws every piece of decor in voxels', () => {
  const pieces = defs.filter((d) => d.layers)
  expect(pieces.length).toBeGreaterThan(25)
  expect(pieces.filter((d) => d.sdf).map((d) => d.id)).toEqual([])
})
