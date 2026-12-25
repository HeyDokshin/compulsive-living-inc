import type { DataTexture } from 'three'
import { expect, it } from 'vitest'
import type { MaterialService } from '../../../src/engine/materials/MaterialService'
import { MaterialTextures } from '../../../src/engine/render/materialTextures'

/** Materials painted when the test says so. */
function painter() {
  const paint: Array<() => void> = []
  const materials = { version: 0, render: (_: string, size: number) => new Promise((done) => paint.push(() => done(new Uint8ClampedArray(size * size * 4)))) }
  return { paint, textures: new MaterialTextures(materials as unknown as MaterialService, () => 1) }
}

it('a room is ready to be shown when every floor and wall of it is painted, not plain grey', async () => {
  const { paint, textures } = painter()
  const floor = textures.get('a:planks', 4) as DataTexture
  const wall = textures.get('a:paper', 8) as DataTexture
  let ready = false
  void textures.ready(5).then(() => (ready = true))
  paint[0]!()
  await new Promise((done) => setTimeout(done))
  expect(ready).toBe(false)
  paint[1]!()
  await expect.poll(() => ready).toBe(true)
  expect([floor.image.width, wall.image.width]).toEqual([4, 8])
  // nothing more to wait for; and never for ever
  expect(await textures.ready(5)).toBe(false)
  textures.get('a:stone', 4)
  expect(await textures.ready(0.01)).toBe(true)
  textures.dispose()
})
