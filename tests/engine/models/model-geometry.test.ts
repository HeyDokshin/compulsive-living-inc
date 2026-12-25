import { describe, expect, it } from 'vitest'
import { ModelDefSchema } from '../../../src/engine/models/defs'
import {
  autoFabric,
  chimneysFor,
  fabricIds,
  fabricWeights,
  flatGeometry,
  furTriangles,
  lampsFor,
  leafColors,
  leafKey,
  placeMatrices,
  resolveColors,
  setGlow,
  toGeometry,
} from '../../../src/engine/models/modelGeometry'
import { surfaceFor } from '../../../src/engine/models/thingMesh'
import { parseLayers } from '../../../src/engine/models/voxelModel'

const def = (more: Record<string, unknown> = {}) =>
  ModelDefSchema.parse({ id: 'test:thing', layers: [['ab', 'bc']], palette: { a: '#8a5a2b', b: '#9a9a9a', c: '#3f8f3a' }, scale: 0.5, ...more })
const model = (d = def()) => parseLayers(d.layers!, d.palette)

describe('colours of a model', () => {
  it('are its own unless a palette recolours a character', () => {
    const d = def()
    const m = model(d)
    expect(resolveColors(m, d)).toBe(m.colors)
    expect(resolveColors(m, d, { b: '#ffffff' })).toEqual(['#000000', '#8a5a2b', '#ffffff', '#3f8f3a'])
    // a .vox file has no characters to recolour
    const vox = def({ layers: undefined, url: 'thing.vox' })
    expect(resolveColors(m, vox, { b: '#ffffff' })).toBe(m.colors)
  })

  it('go onto the vertices by colour index', () => {
    const geo = toGeometry({ position: [0, 0, 0, 1, 0, 0, 0, 1, 0], normal: [0, 0, 1, 0, 0, 1, 0, 0, 1], colorIndex: [1, 2, 9], index: [0, 1, 2] }, [
      '#000000',
      '#ff0000',
      '#0000ff',
    ])
    // an index past the palette falls back to the first colour
    expect([...geo.getAttribute('color').array]).toEqual([1, 0, 0, 0, 0, 1, 0, 0, 0])
    expect(geo.index!.count).toBe(3)
    expect(geo.userData.shared).toBe(true)
  })

  it('tell a tree in other leaves apart, and only a tree', () => {
    const tree = def({ mesh: { file: 'trees.glb', node: 'oak', leaf: 1 } })
    expect(leafKey(tree, { l: '#aabb33', tint: '0.2' })).toBe('|leaf:#aabb33,,,0.2,1')
    expect(leafKey(tree, { l: '#aabb33' })).toBe('|leaf:#aabb33,,,,1')
    // a thinner crown (winter) is drawn apart from a full one
    expect(leafKey(tree, { l: '#aabb33', fill: '0.3' })).toBe('|leaf:#aabb33,,,,0.3')
    expect(leafColors({ l: '#aabb33', fill: '7' }).fill).toBe(1)
    expect(leafColors({ l: '#aabb33', fill: 'bare' }).fill).toBe(1)
    expect(leafKey(tree)).toBe('')
    expect(leafKey(def(), { l: '#aabb33' })).toBe('')
  })
})

describe('the surface a model gets', () => {
  it('is chosen from its colours, three materials at most: the most used ones', () => {
    const d = def({
      layers: [['aaab', 'bbcd', 'eeee']],
      palette: { a: '#8a5a2b', b: '#9a9a9a', c: '#3f8f3a', d: '#f4f1ea', e: '#c8402f' },
    })
    const kinds = Object.fromEntries(Object.entries(d.palette).map(([c, hex]) => [c, surfaceFor(hex)]))
    // five different surfaces would be two too many for this test to mean anything
    expect(new Set(Object.values(kinds)).size).toBeGreaterThan(3)
    const f = autoFabric(model(d), d)!
    expect(fabricIds(f)).toHaveLength(3)
    // a (3 voxels), b (3) and e (4) are used most; c and d (1 each) stay plain
    expect(Object.keys(f.keys).sort()).toEqual(['a', 'b', 'e'])
    expect(f.keys.a).toBe(kinds.a)
    expect(f).toMatchObject({ tile: 6, strength: 0.5, always: true })
  })

  it('is none for a model without colours', () => {
    const d = def({ layers: [['']], palette: {} })
    expect(autoFabric(model(d), d)).toBeNull()
  })

  it('weighs each vertex onto the slot of the character it was painted with', () => {
    const f = { keys: { a: 'core:wood', b: 'core:stone', c: 'core:wood' }, tile: 4, strength: 1, always: true }
    expect(fabricIds(f)).toEqual(['core:wood', 'core:stone'])
    // colour indices: 1 = a, 2 = b, 3 = c, 0 = nothing
    expect([...fabricWeights([1, 2, 3, 0], def().palette, f)]).toEqual([1, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0])
  })
})

describe('parts of a geometry picked by what is painted', () => {
  it('keeps the triangles with fur on a corner', () => {
    expect(furTriangles([0, 1, 2, 2, 3, 4, 4, 5, 0], [0, 0, 0, 0.5, 0, 0])).toEqual([2, 3, 4])
    expect(furTriangles([0, 1, 2], [0, 0, 0])).toEqual([])
  })

  it('makes glow weights only where something glows', () => {
    const lit = def({ glow: { b: 0.8 } })
    const geo = toGeometry(
      { position: [0, 0, 0, 1, 0, 0, 0, 1, 0], normal: [0, 0, 1, 0, 0, 1, 0, 0, 1], colorIndex: [1, 2, 2], index: [0, 1, 2] },
      model(lit).colors,
    )
    setGlow(geo, [1, 1, 1], lit)
    expect(geo.getAttribute('glow')).toBeUndefined()
    setGlow(geo, [1, 2, 2], lit)
    expect([...geo.getAttribute('glow').array].map((v) => Math.round(v * 10) / 10)).toEqual([0, 0.8, 0.8])
  })
})

describe('where things of a model are', () => {
  it('puts its lamps in blocks from where it stands', () => {
    const d = def({ pivot: [1, 0, 1], lights: [{ at: [3, 4, 1], color: '#ffffff', intensity: 2, reach: 6 }] })
    expect(lampsFor(d, model(d))).toEqual([{ x: 1, y: 2, z: 0, r: 1, g: 1, b: 1, intensity: 2, reach: 6 }])
    expect(lampsFor(def(), model())).toEqual([])
  })

  it('puts its chimney tops in blocks from where it stands', () => {
    const d = def({ pivot: [1, 0, 1], smoke: [[3, 6, 0]] })
    expect(chimneysFor(d, model(d))).toEqual([{ x: 1, y: 3, z: -0.5 }])
    expect(chimneysFor(def(), model())).toEqual([])
  })

  it('lays a flat thing as one quad around its pivot: on the floor, or on the wall', () => {
    const m = { size: [4, 1, 2] as [number, number, number], voxels: new Uint8Array(8), colors: ['#000000'] }
    const rug = flatGeometry(m, [2, 0, 1], 'y')
    expect([...rug.getAttribute('position').array]).toEqual([-2, 1, 1, 2, 1, 1, 2, 1, -1, -2, 1, -1])
    expect([...rug.getAttribute('normal').array].slice(0, 3)).toEqual([0, 1, 0])
    const picture = flatGeometry({ ...m, size: [2, 3, 1] }, [1, 0, 0], 'z')
    expect([...picture.getAttribute('position').array]).toEqual([-1, 0, 1, 1, 0, 1, 1, 3, 1, -1, 3, 1])
    expect([...picture.getAttribute('normal').array].slice(0, 3)).toEqual([0, 0, 1])
  })

  it('writes an instance matrix for every copy: scaled, turned about the vertical, moved', () => {
    const out = new Float32Array(32)
    placeMatrices(
      out,
      [
        { x: 1, y: 2, z: 3 },
        { x: 4, y: 5, z: 6, rotY: Math.PI / 2, scale: 2 },
      ],
      0.5,
    )
    expect([...out.slice(0, 16)]).toEqual([0.5, 0, -0, 0, 0, 0.5, 0, 0, 0, 0, 0.5, 0, 1, 2, 3, 1])
    const turned = [...out.slice(16)].map((v) => Math.round(v * 1000) / 1000)
    expect(turned).toEqual([0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 4, 5, 6, 1])
  })
})
