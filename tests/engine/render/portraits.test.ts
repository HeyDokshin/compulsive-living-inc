/** Pictures of characters for the interface: kept by what is in them, but not when somebody was not all there. */
import { BoxGeometry, Group, Mesh, type Object3D } from 'three'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Portraits } from '../../../src/engine/render/Portraits'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'

const pen = { drawImage: () => undefined, createImageData: () => ({ data: { set: () => undefined } }), putImageData: () => undefined }
let shown = 0
beforeEach(() => {
  shown = 0
  vi.stubGlobal('requestAnimationFrame', (go: () => void) => setTimeout(go, 0))
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => pen, toDataURL: () => `picture ${++shown}` }) })
})
afterEach(() => void vi.unstubAllGlobals())

function studio(create: (spec: unknown, passing: boolean) => Object3D) {
  const skinned = { brief: false, blow: () => undefined, eachEyes: (_: (slot: object) => void): void => undefined, fur: {} }
  const info = { render: { calls: 0, triangles: 0 } }
  const renderer = new Proxy({ info, compileAsync: () => Promise.resolve() }, { get: (o, k) => (k in o ? o[k as 'info'] : () => null) })
  const library = { skinned, look: {}, updateFur: () => undefined, loads: { pending: 0 }, pictures: { ready: () => Promise.resolve() } }
  const back = { read: () => Promise.resolve(new Uint8Array(0)) }
  return { skinned, pictures: library.pictures, portraits: new Portraits(createSceneUniforms(), renderer as never, library as never, back as never, create) }
}
const someone = (lacks?: boolean) => {
  const who = new Group().add(new Mesh())
  if (lacks) who.userData.lacksHead = true
  return who
}
const spec = { shape: 'skinned', ref: 'a:b' } as never

it('the same character is drawn once', async () => {
  const { portraits } = studio(() => someone())
  expect([await portraits.of(spec), await portraits.of(spec)]).toEqual(['picture 1', 'picture 1'])
})

it('takes the pictures of a character as they are: a page of portraits makes nobody’s whole', async () => {
  const asked: boolean[] = []
  await studio((_, passing) => (asked.push(passing), someone())).portraits.of(spec)
  expect(asked).toEqual([true])
})

it('one whose head could not be read is drawn again when asked for again', async () => {
  let lacks = true
  const { portraits } = studio(() => someone(lacks))
  expect(await portraits.of(spec)).toBe('picture 1')
  lacks = false
  expect([await portraits.of(spec), await portraits.of(spec)]).toEqual(['picture 2', 'picture 2'])
})

it('one who cannot be made leaves no trace: the next is not made for a picture alone', async () => {
  const { portraits, skinned } = studio(() => {
    throw new Error('no such')
  })
  expect(await portraits.of(spec)).toBe('')
  expect(skinned.brief).toBe(false)
})

it('only whoever is large in theirs has the pictures of their file whole for it', async () => {
  const asked: unknown[] = []
  const who = someone()
  who.userData.pictures = [{ seenAt: (pixels: number) => asked.push(Math.round(pixels)) }]
  const { pictures, portraits, skinned } = studio(() => who)
  pictures.ready = () => (asked.push('ready'), Promise.resolve())
  // (the eyes are a block above the feet: a bust is 0.76 of a block high, the features are 0.54)
  skinned.eachEyes = (fn) => fn({ root: who, height: 1, pose: {} })
  await portraits.of(spec, { of: 'bust' })
  await portraits.of(spec, { of: 'features', px: 256 })
  expect(asked).toEqual([168, 'ready', 474, 'ready'])
})

it('a face under a wide brim is taken with the whole of the hat', async () => {
  const taken: number[] = []
  const wearing = (name: string, wide: number) => {
    const who = someone()
    const hat = new Group().add(new Mesh(new BoxGeometry(wide, 0.2, wide)))
    hat.name = name
    hat.position.y = 1.4
    who.add(hat)
    who.userData.pictures = [{ seenAt: (pixels: number) => taken.push(128 / pixels) }]
    return who
  }
  for (const wide of [0.6, 1.6]) {
    const { portraits, skinned } = studio(() => wearing('worn:hat', wide))
    skinned.eachEyes = (fn) => fn({ root: null, height: 1, pose: {} })
    await portraits.of({ shape: 'skinned', ref: 'a:b', wear: { hat: 'worn:hat' } } as never)
  }
  const [cap, brim] = taken as [number, number]
  expect(cap).toBeLessThan(1.4)
  expect(brim).toBeGreaterThan(1.6)
  expect(brim).toBeLessThan(1.8)
})
