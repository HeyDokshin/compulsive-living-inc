/** Out of a file with many things only those asked for are read, however often it was closed meanwhile. */
import { BufferAttribute, BufferGeometry } from 'three'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { GltfPack } from '../../../src/engine/models/GltfPack'
import { aboutPivot } from '../../../src/engine/models/ModelGeometries'
import { repoPath } from '../../helpers/content'
import { readFileSync } from 'node:fs'

/** One of the things of the shop's pack. */
const NODE = 'loaves_row'

const read = vi.fn((url: string) => {
  const file = readFileSync(repoPath(url))
  return Promise.resolve({ status: 200, arrayBuffer: () => Promise.resolve(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength)) })
})
beforeEach(() => (vi.stubGlobal('fetch', read.mockClear()), vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })))
afterEach(() => (vi.useRealTimers(), vi.unstubAllGlobals()))

it('a thing is the same whether the file is open or has been closed since; a name it does not have is nothing', async () => {
  const pack = await GltfPack.read('shop:market', 'content/shop/models/market.glb')
  const first = await pack.shape(NODE)
  expect(first!.geometry.getAttribute('position').count).toBeGreaterThan(3)
  expect(first!.look).toBe(pack.looks[0])
  expect(read).toHaveBeenCalledTimes(1)
  vi.advanceTimersByTime(60_000)
  const again = await pack.shape(NODE)
  expect(read).toHaveBeenCalledTimes(2)
  expect(again!.geometry.getAttribute('position').array).toEqual(first!.geometry.getAttribute('position').array)
  expect(await pack.shape('no such thing')).toBeNull()
  pack.dispose()
})

it('a shape is moved to the pivot of the first who draws it, and copied for whoever wants another', () => {
  const shape = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array([4, 4, 4]), 3))
  const at = (g: BufferGeometry) => [...g.getAttribute('position').array]
  const mine = aboutPivot(shape, [1, 2, 3])
  expect([mine === shape, at(mine)]).toEqual([true, [3, 2, 1]])
  expect(aboutPivot(shape, [1, 2, 3])).toBe(shape)
  const other = aboutPivot(shape, [0, 0, 4])
  expect([other === shape, at(other), at(shape)]).toEqual([false, [4, 4, 0], [3, 2, 1]])
  const own = aboutPivot(shape, [1, 2, 3], true)
  expect([own === shape, at(own)]).toEqual([false, [3, 2, 1]])
})
