/** What the camera looks over: how high a building stands when it is all there, whenever it is asked. */
import { BoxGeometry, Group, Mesh } from 'three'
import { expect, it } from 'vitest'
import { roofs } from '../../../src/engine/render/roofs'
import type { Entity } from '../../../src/engine/types'

/** A building of 3 × 3 blocks, 4 high, on ground 2 blocks up; its view as the renderer would make it. */
function building(w = 3) {
  const view = new Group()
  view.position.set(5, 2, 5)
  const walls = new Mesh(new BoxGeometry(w, 4, w))
  walls.position.y = 2
  view.add(walls)
  view.userData.cullNodes = 2
  const e = { transform: { x: 5, y: 2, z: 5, rotY: 0 }, blocker: { w, d: w }, view } as unknown as Entity
  return { view, high: roofs({ at: () => e }) }
}

it('a building first asked about while it grows in is as high as when it has grown', () => {
  const { view, high } = building()
  view.scale.setScalar(0.2)
  expect(high(5, 5)).toBeCloseTo(6)
  view.scale.setScalar(1)
  expect(high(5, 5)).toBeCloseTo(6)
})

it('one stretched on its way down is as high as it will stand', () => {
  const { view, high } = building()
  view.scale.set(0.9, 1.3, 0.9)
  view.position.y = 7
  expect(high(5, 5)).toBeCloseTo(6)
})

it('is measured again when its model comes, and a small thing is no building', () => {
  const { view, high } = building()
  const walls = view.children[0]!
  view.clear()
  view.userData.cullNodes = 1
  expect(high(5, 5)).toBeCloseTo(2)
  view.add(walls)
  view.userData.cullNodes = 2
  expect(high(5, 5)).toBeCloseTo(6)
  expect(building(2).high(5, 5)).toBe(0)
})
