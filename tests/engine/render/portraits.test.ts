/** Pictures of characters for the interface: kept by what is in them, but not when somebody was not all there. */
import { Group, Mesh, type Object3D } from 'three'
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

function studio(create: () => Object3D) {
  const skinned = { brief: false, blow: () => undefined, eachEyes: () => undefined, fur: {} }
  const info = { render: { calls: 0, triangles: 0 } }
  const renderer = new Proxy({ info, compileAsync: () => Promise.resolve() }, { get: (o, k) => (k in o ? o[k as 'info'] : () => null) })
  const library = { skinned, look: {}, updateFur: () => undefined, loads: { pending: 0 }, pictures: { ready: () => Promise.resolve() } }
  const back = { read: () => Promise.resolve(new Uint8Array(0)) }
  return { skinned, portraits: new Portraits(createSceneUniforms(), renderer as never, library as never, back as never, create) }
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
