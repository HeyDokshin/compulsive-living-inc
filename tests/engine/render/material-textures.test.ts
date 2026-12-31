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
  expect(textures.pending).toBe(2)
  paint[0]!()
  await expect.poll(() => textures.pending).toBe(1)
  paint[1]!()
  await expect.poll(() => textures.pending).toBe(0)
  expect([floor.image.width, wall.image.width]).toEqual([4, 8])
  // one that is there already is not waited for again
  textures.get('a:planks', 4)
  expect(textures.pending).toBe(0)
  textures.dispose()
})
