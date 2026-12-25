import { describe, expect, it } from 'vitest'
import { shadeParts, splitBoxes } from '../../../src/engine/models/pieces'
import { flatAxis, flatPicture, partsOf } from '../../../src/engine/models/thingMesh'
import { parseLayers } from '../../../src/engine/models/voxelModel'

// a little bench: two legs (q) under a seat of light and dark planks (p, P)
const bench = parseLayers(
  [
    ['q..q', 'q..q'],
    ['pppp', 'PPPP'],
  ],
  { p: '#c99560', P: '#b58450', q: '#6e4630' },
)

describe('pieces of a model', () => {
  it('splits a model into boxes per color, or per part', () => {
    expect(splitBoxes(bench)).toHaveLength(4) // two legs, two planks
    const parts = shadeParts(bench.colors, 70)
    expect(parts).toEqual([0, 1, 1, 3]) // P joins p; the dark legs stay apart
    const boxes = splitBoxes(bench, (c) => parts[c]!)
    expect(boxes).toHaveLength(3) // the seat is one box now
    const seat = boxes.find((b) => b.min[1] === 1)!
    expect(seat).toMatchObject({ min: [0, 1, 0], max: [4, 2, 2] })
  })

  it('covers every voxel once', () => {
    const boxes = splitBoxes(bench)
    const volume = boxes.reduce((s, b) => s + (b.max[0] - b.min[0]) * (b.max[1] - b.min[1]) * (b.max[2] - b.min[2]), 0)
    expect(volume).toBe(bench.voxels.filter((v) => v).length)
  })

  it('keeps different materials apart even when the colors are close', () => {
    expect(shadeParts(['#000000', '#808080', '#828282'], 70, () => false)).toEqual([0, 1, 2])
  })
})

describe('flat things', () => {
  const rug = parseLayers([['.aa.', 'abba', 'abba', '.aa.']], { a: '#ff0000', b: '#0000ff' })
  it('knows a rug lies flat and a picture hangs', () => {
    expect(flatAxis(rug, 4)).toBe('y')
    expect(flatAxis(parseLayers([['aaaa'], ['aaaa'], ['aaaa'], ['aaaa']], { a: '#ffffff' }), 4)).toBe('z')
    expect(flatAxis(bench)).toBeNull()
  })
  it('paints its picture from above, see-through where empty but with the color next to it', () => {
    const pic = flatPicture(rug, 'y', rug.colors)
    expect([pic.w, pic.h]).toEqual([4, 4])
    const at = (x: number, y: number) => [...pic.rgba.slice((y * 4 + x) * 4, (y * 4 + x) * 4 + 4)]
    expect(at(1, 1)).toEqual([0, 0, 255, 255])
    expect(at(1, 0)).toEqual([255, 0, 0, 255])
    const corner = at(0, 0)
    expect(corner[3]).toBe(0) // empty…
    expect(corner[0]).toBe(255) // …but red, like its neighbours: no dark fringe when scaled
    expect(pic.main).toBe(1) // red covers most
  })
})

describe('pieces of a thing', () => {
  it('never merge glass that lights up with a wall of nearly its colour', () => {
    const palette = { g: '#a6d8f0', b: '#a6cbea' }
    const model = parseLayers([['gb']], palette)
    const dim = partsOf(model, { palette }, 70)
    expect(dim[1]).toBe(dim[2])
    const lit = partsOf(model, { palette, glow: { g: 1 } }, 70)
    expect(lit[1]).not.toBe(lit[2])
  })
})
