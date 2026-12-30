/** A model's picture is let go of once the graphics card has it, and read again when the card needs it once more. */
import { Texture } from 'three'
import { expect, it, vi } from 'vitest'
import { letGoOnceDrawn, picturesOf, readAgain } from '../../../src/engine/models/pictures'

const bitmap = (side: number) => ({ width: side, height: side, close: vi.fn() })
/** As three does once it has handed a picture over. */
const upload = (t: Texture) => (t.onUpdate as unknown as (t: Texture) => void)(t)

function pack(side = 8) {
  const [color, relief] = [bitmap(side), bitmap(side)].map((b) => new Texture(b)) as [Texture, Texture]
  const associations = new Map<object, object>([
    [color, { textures: 1 }],
    [relief, { textures: 0 }],
    [{}, { meshes: 0 }],
  ])
  return { color, relief, set: picturesOf({ parser: { associations } } as never, 'a.glb') }
}

it('is let go of once it is drawn, and still says how big it is', () => {
  const image = bitmap(16)
  const texture = new Texture(image)
  letGoOnceDrawn(texture)
  expect(image.close).not.toHaveBeenCalled()
  upload(texture)
  expect(image.close).toHaveBeenCalledOnce()
  expect([texture.image, texture.userData.size]).toEqual([null, { width: 16, height: 16 }])
  // (the same picture handed over a second time: nothing left to let go of)
  upload(texture)
  expect(image.close).toHaveBeenCalledOnce()
})

it('each picture is read again into its own place, from the file or from the one with the other size', async () => {
  const { color, relief, set } = pack()
  upload(color)
  const [first, second] = [bitmap(4), bitmap(4)]
  const read = vi.fn(() => Promise.resolve([{ image: first }, { image: second }] as unknown as Texture[]))
  const versions = [color.version, relief.version]
  const freed = vi.fn()
  color.addEventListener('dispose', freed)
  await readAgain(set, 'small.glb', read)
  expect(read).toHaveBeenCalledWith('small.glb')
  expect([relief.image, color.image]).toEqual([first, second])
  expect([color.version > versions[0]!, relief.version > versions[1]!]).toEqual([true, true])
  expect(freed).toHaveBeenCalledOnce()
  // from now on that is where they are from
  await readAgain(set, undefined, read)
  expect(read).toHaveBeenLastCalledWith('small.glb')
  // …and they are let go of again
  upload(color)
  expect(second.close).toHaveBeenCalledOnce()
})

it('a file that cannot be read leaves them as they are', async () => {
  const { color, set } = pack()
  const had: unknown = color.image
  await readAgain(set, 'small.glb', () => Promise.reject(new Error('gone')))
  expect([color.image, set.url]).toEqual([had, 'a.glb'])
})
