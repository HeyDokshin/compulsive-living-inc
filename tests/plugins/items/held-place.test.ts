import { expect, it } from 'vitest'
import JSON5 from 'json5'
import { readFileSync } from 'node:fs'
import { ModelDefSchema } from '../../../src/engine/models/defs'
import { heldPlace } from '../../../src/plugins/items/held'

const GRIP = [2.5, 8.2, 1.5] as const

it('holds a thing by its grip, given in sixteenths of a block, at the size it is handed', () => {
  const p = heldPlace(GRIP, { size: [5, 12, 3], pivot: [2.5, 0, 1.5], scale: 1 / 16 }, 0.7)
  expect(p.size).toBeCloseTo(1)
  expect([p.x, p.y, p.z].map((v) => +v.toFixed(4))).toEqual([0, -5.74, 0])
  expect(p.reach).toBeCloseTo(3.8 * 0.7)
})

it('holds a thing drawn three times as fine in the same place, at the same size', () => {
  const p = heldPlace(GRIP, { size: [15, 36, 9], pivot: [7.5, 0, 4.5], scale: 1 / 48 }, 0.7)
  expect(p.size).toBeCloseTo(1 / 3)
  expect([p.x, p.y, p.z].map((v) => +v.toFixed(4))).toEqual([0, -5.74, 0])
  expect(p.reach).toBeCloseTo(3.8 * 0.7)
})

it('holds a thing without a grip by its foot', () => {
  const p = heldPlace(undefined, { size: [15, 36, 9], pivot: [7.5, 0, 4.5], scale: 1 / 48 }, 0.7)
  expect([p.x, p.y, p.z]).toEqual([0, 0, 0])
  expect(p.reach).toBeCloseTo(12 * 0.7)
})

it('draws the tools three times as fine, in plain voxels, as tall as they were (to a sixteenth)', () => {
  const read = (pack: string) => ModelDefSchema.array().parse(JSON5.parse(readFileSync(`content/${pack}/models.json5`, 'utf8')))
  const defs = [...read('items'), ...read('balloons')]
  const was: Record<string, number> = {
    'core:shovel': 12,
    'landscaping:big_shovel': 14,
    'core:axe': 12,
    'core:net': 12,
    'core:fishing_rod': 13,
    'core:watering_can': 6,
    'balloons:slingshot': 10,
  }
  for (const [id, tall] of Object.entries(was)) {
    const d = defs.find((m) => m.id === id)!
    expect(d.scale, id).toBeCloseTo(1 / 48)
    expect(d.style, id).toBe('blocks')
    expect(d.layers!.length, id).toBeGreaterThan(tall * 2)
    expect(d.layers!.length, id).toBeLessThanOrEqual(tall * 3 + 3)
  }
})
