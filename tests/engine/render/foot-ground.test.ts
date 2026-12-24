import { expect, it } from 'vitest'
import { FootSurfaces } from '../../../src/engine/render/FootGround'

it('uses the drawn tread over its proxy block, and removes it with the room', () => {
  const ground = new FootSurfaces()
  ground.floor = () => 1
  const drop = ground.add([
    { x0: 0, x1: 0.35, z0: 0, z1: 1, y: 0.25 },
    { x0: 0.3, x1: 0.68, z0: 0, z1: 1, y: 0.5 },
  ])
  expect(ground.height(0.17, 0.5, 0.2, 0.3)).toBe(0.25)
  expect(ground.height(0.33, 0.5, 0.35, 0.3)).toBe(0.5)
  expect(ground.height(0.33, 0.5, 2, 0.3)).toBeUndefined()
  drop()
  expect(ground.height(0.33, 0.5, 0.35, 0.3)).toBe(1)
})
