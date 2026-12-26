import { expect, it } from 'vitest'
import JSON5 from 'json5'
import { readFileSync } from 'node:fs'
import { ModelDefSchema } from '../../../src/engine/models/defs'
import { Group, Vector3 } from 'three'
import { ItemDefSchema } from '../../../src/engine/items/defs'
import { madeCorners } from '../../helpers/made'
import { heldPlace, heldTip, toolRecoil, wristLag } from '../../../src/plugins/items/held'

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

it('draws the tools of shapes, as tall as they were in voxels (to a sixteenth), with the handle in the fist', () => {
  const read = (pack: string) => ModelDefSchema.array().parse(JSON5.parse(readFileSync(`content/${pack}/models.json5`, 'utf8')))
  const held = (pack: string) => ItemDefSchema.array().parse(JSON5.parse(readFileSync(`content/${pack}/items.json5`, 'utf8')).entries)
  const defs = [...read('items'), ...read('balloons')]
  const items = [...held('items'), ...held('balloons')]
  const was: Record<string, number> = {
    'core:shovel': 12,
    'landscaping:big_shovel': 15,
    'core:axe': 12,
    'core:net': 12,
    'core:fishing_rod': 13,
    'core:watering_can': 5.5,
    'balloons:slingshot': 9.5,
  }
  for (const [id, tall] of Object.entries(was)) {
    const d = defs.find((m) => m.id === id)!
    const { corners, min, size } = madeCorners(d)
    const cell = d.scale * 16
    expect(Math.abs(size[1] * cell - tall), id).toBeLessThan(0.7)
    // a ring of the handle is round the grip: something of the thing on every side of it, near
    const [x, y, z] = items.find((i) => i.model === id)!.held!.grip!
    const near = corners.map((p) => p.map((v, k) => (v - min[k]!) * cell)).filter((p) => Math.abs(p[1]! - y) < 3 && Math.hypot(p[0]! - x, p[2]! - z) < 1.1)
    for (const [axis, at] of [[0, x], [2, z]] as const) for (const side of [-1, 1]) expect(near.some((p) => (p[axis]! - at) * side > 0.05), `${id} ${axis} ${side}`).toBe(true) // prettier-ignore
  }
})

it('keeps all four authored grips at the palm through tool lag and recoil and measures the real rod tip', () => {
  const defs = ModelDefSchema.array().parse(JSON5.parse(readFileSync('content/items/models.json5', 'utf8')))
  const items = ItemDefSchema.array().parse(JSON5.parse(readFileSync('content/items/items.json5', 'utf8')).entries)
  // (the tip that is measured is the rod's: it has one)
  expect(items.find((d) => d.id === 'core:fishing_rod')!.held!.tip).toHaveLength(3)
  for (const id of ['core:axe', 'core:shovel', 'core:net', 'core:fishing_rod']) {
    const item = items.find((d) => d.id === id)!
    const model = defs.find((d) => d.id === item.model)!
    const hold = item.held!
    const { corners, min, size } = madeCorners(model)
    const pivot = [-min[0], -min[1], -min[2]] as const
    const info = { size, pivot, scale: model.scale }
    const scale = 0.9
    const place = heldPlace(hold.grip, info, scale)
    const palm = new Group()
    palm.position.set(9, 2, 5)
    const holder = new Group()
    palm.add(holder)
    const mesh = new Group()
    holder.add(mesh)
    mesh.position.set(place.x, place.y, place.z)
    mesh.scale.setScalar(place.size * scale)
    const grip = new Vector3(...hold.grip!).multiplyScalar(1 / place.size).sub(new Vector3(...pivot))
    for (const pose of [-0.8, 0, 0.8]) {
      palm.rotation.set(pose, pose * 0.6, pose * 0.25)
      holder.rotation.set(pose + wristLag(5, hold.lag!, 0, 0.05) + toolRecoil(0.03, hold.recoil ?? 0), hold.turn ?? 0, 0)
      expect(mesh.localToWorld(grip.clone()).distanceTo(palm.getWorldPosition(new Vector3())), id).toBeLessThan(1e-6)
      if (hold.tip) {
        const expected = new Vector3(...hold.tip).multiplyScalar(1 / place.size).sub(new Vector3(...pivot))
        const tip = new Vector3(...heldTip(place, scale, pivot, hold.tip))
        expect(holder.localToWorld(tip).distanceTo(mesh.localToWorld(expected))).toBeLessThan(1e-6)
        // the end of the pole itself: its topmost corners are round it
        const end = corners.filter((c) => c[1] > min[1] + size[1] - 0.1).map((c) => c.map((v, k) => (v - min[k]!) * model.scale * 16))
        expect(end.length).toBeGreaterThan(3)
        for (const c of end) expect(Math.hypot(c[0]! - hold.tip[0]!, c[1]! - hold.tip[1]!, c[2]! - hold.tip[2]!)).toBeLessThan(0.2)
      }
    }
  }
})

it('kicks after the contact and settles smoothly, with equivalent wrist lag at different frame rates', () => {
  expect(toolRecoil(0, 0.2)).toBe(0)
  expect(toolRecoil(0.03, 0.2)).toBeGreaterThan(0.05)
  expect(toolRecoil(0.1, 0.2)).toBeLessThan(0)
  expect(toolRecoil(0.45, 0.2)).toBe(0)
  const fast = Array.from({ length: 12 }).reduce<number>((angle) => wristLag(5, 0.04, angle, 1 / 120), 0)
  const slow = Array.from({ length: 3 }).reduce<number>((angle) => wristLag(5, 0.04, angle, 1 / 30), 0)
  expect(fast).toBeCloseTo(slow)
  expect(slow).toBeLessThan(0)
})
