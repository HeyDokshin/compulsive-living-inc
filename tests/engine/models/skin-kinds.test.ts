import { BufferAttribute, BufferGeometry, Texture } from 'three'
import { afterEach, expect, it, vi } from 'vitest'
import { kindFinder, setKinds } from '../../../src/engine/models/skinKinds'

const SKIN = 0
const FUR = 1
const HAIR = 2
const LEATHER = 5

it('a spot is made of what its colour is nearest to, more by hue than by brightness', () => {
  const find = kindFinder([
    { color: '#f4bca0', is: 'skin' },
    { color: '#4a2414', is: 'hair' },
  ])
  expect(find(0xf0, 0xb8, 0x9c, 1)).toBe(SKIN)
  // shaded skin is skin still
  expect(find(0xb4, 0x86, 0x70, 1)).toBe(SKIN)
  expect(find(0x55, 0x2c, 0x18, 1)).toBe(HAIR)
})

it('the same colour can be one thing below and another above', () => {
  const find = kindFinder([
    { color: '#3b2820', is: 'leather', to: 0.3 },
    { color: '#3b2820', is: 'fur', from: 1 },
  ])
  expect(find(0x3b, 0x28, 0x20, 0.1)).toBe(LEATHER)
  expect(find(0x3b, 0x28, 0x20, 1.4)).toBe(FUR)
  expect(find(0x3b, 0x28, 0x20, 0.6)).toBe(-1)
})

it('without a picture every vertex still has its two sets of weights, empty', () => {
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(9), 3))
  setKinds(g, null, [{ color: '#ffffff', is: 'fur' }])
  expect(g.getAttribute('kindA').count).toBe(3)
  expect(Math.max(...g.getAttribute('kindA').array, ...g.getAttribute('kindB').array)).toBe(0)
})

afterEach(() => void vi.unstubAllGlobals())

it('a light character is plain cloth all over, and still knows where it is bare', () => {
  // (a picture of hair alone)
  const data = new Uint8ClampedArray(256 * 256 * 4)
  for (let i = 0; i < data.length; i += 4) data.set([0x4a, 0x24, 0x14, 255], i)
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({ drawImage() {}, getImageData: () => ({ data }) }) }) })
  for (const plain of [false, true]) {
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(9), 3))
    g.setAttribute('uv', new BufferAttribute(new Float32Array(6), 2))
    setKinds(g, new Texture({} as HTMLImageElement), [{ color: '#4a2414', is: 'hair' }], plain)
    expect([...g.getAttribute('bare').array]).toEqual([1, 1, 1])
    expect(g.getAttribute('kindA').array[HAIR]).toBe(plain ? 0 : 255)
  }
})
