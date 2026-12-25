import { describe, expect, it } from 'vitest'
import { GroundCover, type GroundLayer } from '../../../src/engine/render/GroundCover'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'

const SIZE = 8
const map = (fill = 0) => ({ sizeX: SIZE, sizeZ: SIZE, data: new Uint8Array(SIZE * SIZE).fill(fill) })

function cover() {
  const uniforms = createSceneUniforms()
  const island = { world: { originX: 0, originZ: 0 } }
  const atlas = { table: {}, detail: { variants: [] } }
  const palette = { peek: () => undefined }
  const c = new GroundCover(uniforms, island as never, atlas as never, palette as never)
  uniforms.terrain.uSnow.value = 1
  uniforms.terrain.uSnowDepth.value = 0.3
  return { c, u: uniforms.fields, island }
}

describe('layers of the ground', () => {
  it('a layer gets a channel, and what it does is numbers in that channel', () => {
    const { c, u } = cover()
    c.setLayer('a:trail', { map: map(), paint: { block: 'core:dirt', on: [] }, snowThin: 0.9, bare: true })
    c.setLayer('b:roof', { map: map(), dry: true, snowThin: 0.5 })
    c.setLayer('c:shovel', { map: map(), snowClear: true })
    expect(u.uFieldsPaint.value).toEqual([1, 0, 0, 0])
    expect(u.uFieldsBare.value).toEqual([1, 0, 0, 0])
    expect(u.uFieldsThin.value).toEqual([0.9, 0.5, 0, 0])
    expect(u.uFieldsDry.value).toEqual([0, 1, 0, 0])
    expect(u.uFieldsClear.value).toEqual([0, 0, 1, 0])
  })

  it('a layer can gather fallen leaves', () => {
    const { c, u } = cover()
    c.setLayer('a:shade', { map: map(), dry: true })
    c.setLayer('b:drifts', { map: map(), litter: true, gradual: true })
    expect(u.uFieldsLitter.value).toEqual([0, 1, 0, 0])
    c.setLayer('b:drifts', null)
    expect(u.uFieldsLitter.value).toEqual([0, 0, 0, 0])
  })

  it('the snow lies by the layers, whoever brought them', () => {
    const { c } = cover()
    const open = c.snowDepth(4.5, 4.5)
    expect(open).toBeGreaterThan(0)
    c.setLayer('mod:ash', { map: map(255), snowThin: 0.9 })
    const thin = c.snowDepth(4.5, 4.5)
    expect(thin).toBeLessThan(open)
    c.setLayer('mod:fire', { map: map(255), snowClear: true })
    expect(c.snowDepth(4.5, 4.5)).toBe(0)
    c.setLayer('mod:fire', null)
    expect(c.snowDepth(4.5, 4.5)).toBe(thin)
    c.setLayer('mod:ash', null)
    expect(c.snowDepth(4.5, 4.5)).toBe(open)
  })

  it('a layer put again keeps its channel, one taken away frees it', () => {
    const { c, u } = cover()
    c.setLayer('a', { map: map(), dry: true })
    c.setLayer('b', { map: map(), bare: true })
    c.setLayer('a', { map: map(), snowThin: 0.4 })
    expect(u.uFieldsThin.value).toEqual([0.4, 0, 0, 0])
    expect(u.uFieldsDry.value).toEqual([0, 0, 0, 0])
    c.setLayer('a', null)
    c.setLayer('c', { map: map(), dry: true })
    expect(u.uFieldsDry.value).toEqual([1, 0, 0, 0])
    expect(u.uFieldsBare.value).toEqual([0, 1, 0, 0])
    // taking away what is not there is nothing
    c.setLayer('nobody', null)
    expect(u.uFieldsDry.value).toEqual([1, 0, 0, 0])
    expect(u.uFieldsBare.value).toEqual([0, 1, 0, 0])
  })

  it('there is room for four, and one of them is drawn as a block: more is refused by name', () => {
    const { c, u } = cover()
    const paint = { block: 'core:dirt', on: [] }
    c.setLayer('a', { map: map(), paint })
    expect(() => c.setLayer('b', { map: map(), paint })).toThrow(/"b".*"a" is drawn as a block/)
    for (const id of ['b', 'c', 'd']) c.setLayer(id, { map: map() })
    expect(() => c.setLayer('e', { map: map(), dry: true })).toThrow(/"e".*room for 4.*a, b, c, d/)
    // the refused one left nothing behind
    expect(u.uFieldsDry.value).toEqual([0, 0, 0, 0])
    c.setLayer('d', null)
    c.setLayer('e', { map: map(), dry: true })
    expect(u.uFieldsDry.value).toEqual([0, 0, 0, 1])
  })

  it('an island of another size: the maps of the old one make way for its own, whoever brings theirs first', () => {
    const { c, u, island } = cover()
    const sized = (size: number) => ({ sizeX: size, sizeZ: size, data: new Uint8Array(size * size) })
    Object.assign(island.world, { sizeX: SIZE, sizeZ: SIZE })
    c.setLayer('a:trail', { map: sized(SIZE), bare: true })
    c.setLayer('b:roof', { map: sized(SIZE), dry: true })
    c.setLayer('c:shovel', { map: sized(SIZE), snowClear: true })
    Object.assign(island.world, { sizeX: 6, sizeZ: 6 })
    c.setLayer('b:roof', { map: sized(6), dry: true })
    expect(u.uFieldsSize.value).toEqual([6, 6])
    // what the others drew was the old island's
    expect([u.uFieldsBare.value, u.uFieldsClear.value]).toEqual([
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ])
    c.layerChanged('c:shovel')
    c.setLayer('a:trail', { map: sized(6), bare: true })
    c.setLayer('c:shovel', { map: sized(6), snowClear: true })
    expect([u.uFieldsBare, u.uFieldsClear, u.uFieldsDry].map((f) => f.value.reduce((n, v) => n + v, 0))).toEqual([1, 1, 1])
    // a map of no size of the island's is refused, and takes nobody's place
    expect(() => c.setLayer('mod:ash', { map: sized(4) })).toThrow(/"mod:ash".*island's size/)
    expect(u.uFieldsSize.value).toEqual([6, 6])
  })

  it('what stands in the snow is looked at again when a layer that moves the snow changes, not one that changes by steps', () => {
    const { c } = cover()
    const layer = (over: Partial<GroundLayer>): GroundLayer => ({ map: map(), ...over })
    c.setLayer('shovel', layer({ snowClear: true }))
    c.setLayer('trail', layer({ snowThin: 0.9, gradual: true }))
    c.setLayer('wet', layer({ dry: true }))
    const v = c.snowVersion
    c.layerChanged('trail')
    c.layerChanged('wet')
    c.layerChanged('nobody')
    expect(c.snowVersion).toBe(v)
    c.layerChanged('shovel')
    expect(c.snowVersion).toBe(v + 1)
    c.setLayer('trail', null)
    expect(c.snowVersion).toBe(v + 2)
  })
})
