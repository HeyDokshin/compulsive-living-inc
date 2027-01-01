import { expect, it, vi } from 'vitest'
import { DrawingSchema } from '../../../src/engine/models/drawings'
import { FaceAtlas } from '../../../src/engine/models/FaceAtlas'

/** A page with canvases that note what is drawn on them, and images that come when they are told to. */
function page() {
  const drawn: unknown[][] = []
  const images: Array<{ src: string; come: () => void; fail: () => void }> = []
  const nothing = () => {}
  const context = new Proxy({ drawImage: (image: { src: string }, ...at: number[]) => void drawn.push([image.src, ...at]) } as Record<string, unknown>, {
    get: (of, name: string) => of[name] ?? nothing,
    set: () => true,
  })
  vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => context }) })
  vi.stubGlobal(
    'Image',
    class {
      src = ''
      come = nothing
      fail = nothing
      decode() {
        images.push(this)
        return new Promise<void>((resolve, reject) => Object.assign(this, { come: resolve, fail: reject }))
      }
    },
  )
  return { drawn, images }
}
const atlasOf = (...ids: string[]) => {
  const defs = new Map(ids.map((id) => [id, DrawingSchema.parse({ id, size: [60, 80], url: `${id}.webp` })]))
  const tracked = vi.fn<(load: Promise<void>) => void>()
  return { atlas: new FaceAtlas({ get: (id: string) => defs.get(id)! }, tracked), tracked }
}

it('a photo is drawn where it belongs once its file has come, and the card is given the new picture', async () => {
  const { drawn, images } = page()
  const { atlas, tracked } = atlasOf('a:pip', 'a:myata')
  const [x, y, w, h] = atlas.place('a:pip')!
  atlas.place('a:pip')
  atlas.place('a:myata')
  expect(images.map((i) => i.src)).toEqual(['a:pip.webp', 'a:myata.webp'])
  expect(tracked).toHaveBeenCalledTimes(2)
  let ready = false
  const all = atlas.ready().then(() => (ready = true))
  await new Promise((done) => setTimeout(done)) // (drawn again with the font)
  const before = atlas.uniforms.uFaces.value!.version
  drawn.length = 0
  images[0]!.come()
  await vi.waitFor(() => expect(drawn).toEqual([['a:pip.webp', x, y, w, h]]))
  expect(atlas.uniforms.uFaces.value!.version).toBeGreaterThan(before)
  expect(ready).toBe(false)
  images[1]!.come()
  await all
})

it('a file that cannot be read leaves the paper bare, and nobody waits for it for ever', async () => {
  const { drawn, images } = page()
  const { atlas } = atlasOf('a:pip')
  atlas.place('a:pip')
  images[0]!.fail()
  await atlas.ready()
  drawn.length = 0
  atlas.place('a:pip')
  expect(drawn).toEqual([])
})
