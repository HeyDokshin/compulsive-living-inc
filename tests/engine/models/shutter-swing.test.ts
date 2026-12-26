/** A building's shutters are found at the end of its mesh and shut over the glass, meeting in the middle. */
import { BoxGeometry, type BufferGeometry } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { expect, it } from 'vitest'
import { findShutters, SHUTTER_POINTS, swingShutter } from '../../../src/engine/models/shutterSwing'

const at = (g: BufferGeometry, x: number, y: number, z: number) => g.translate(x, y, z)
// a wall whose front is at z = 5, its window between two shutters each narrower than half of it
const house = mergeGeometries([
  at(new BoxGeometry(20, 10, 10, 3, 3, 3), 0, 5, 0),
  at(new BoxGeometry(1.5, 3, 0.4), -2.85, 5, 5.2),
  at(new BoxGeometry(1.5, 3, 0.4), 2.85, 5, 5.2),
])
const position = house.getAttribute('position').array
const normal = house.getAttribute('normal').array

it('finds them in pairs and none in a house without', () => {
  const found = findShutters(position, house.index!.array)
  expect(found.map((s) => [s.along, s.front, s.away])).toEqual([
    [0, 1, -1],
    [0, 1, 1],
  ])
  const bare = new BoxGeometry(20, 10, 10, 3, 3, 3)
  expect(findShutters(bare.getAttribute('position').array, bare.index!.array)).toEqual([])
})

it('open they are as drawn; shut they cover the window and stay out of the wall', () => {
  const found = findShutters(position, house.index!.array)
  const into = { position: new Float32Array(found.length * SHUTTER_POINTS * 3), normal: new Float32Array(found.length * SHUTTER_POINTS * 3) }
  found.forEach((s, k) => swingShutter(s, 0, { position, normal }, into, k * SHUTTER_POINTS))
  found.forEach((s, k) => {
    for (let i = 0; i < SHUTTER_POINTS * 3; i++) expect(into.position[k * SHUTTER_POINTS * 3 + i]).toBeCloseTo(position[s.first * 3 + i]!)
  })
  found.forEach((s, k) => swingShutter(s, Math.PI, { position, normal }, into, k * SHUTTER_POINTS))
  const xs = [...into.position].filter((_, i) => i % 3 === 0)
  const zs = [...into.position].filter((_, i) => i % 3 === 2)
  // (and lap over its frame a little)
  expect(Math.min(...xs)).toBeLessThan(-2.3)
  expect(Math.max(...xs)).toBeGreaterThan(2.3)
  // (the left one ends where the right one begins)
  expect(Math.max(...xs.slice(0, SHUTTER_POINTS))).toBeCloseTo(0)
  expect(Math.min(...zs)).toBeGreaterThan(5)
})
