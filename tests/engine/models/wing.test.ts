import { describe, expect, it } from 'vitest'
import { parseLayers } from '../../../src/engine/models/voxelModel'
import { wingPicture } from '../../../src/engine/models/wing'

const palette = { A: '#ff0000', B: '#0000ff' }
/** A step of a staircase, as an outline drawn on a coarse grid has them, blue at the far end. */
const stairs = parseLayers([['AAAAAAAAAAAA', 'AAAAAAAAAAAA', 'AAAAAAAAAA..', 'AAAAAAAAAA..', 'BBBBBBBB....', 'BBBBBBBB....']], palette)
const colors = ['', palette.A, palette.B]

describe('the picture of a wing', () => {
  const pic = wingPicture(stairs, colors, [0, 1, 0.4], [0, 0], 0)
  const at = (x: number, z: number) => {
    const per = pic.w / (12 + 4)
    const i = (Math.floor((z + 2) * per) * pic.w + Math.floor((x + 2) * per)) * 4
    return [...pic.rgba.slice(i, i + 4)]
  }

  it('keeps the colours of its cells, and how much each hides', () => {
    expect(at(4, 1)).toEqual([255, 0, 0, 255])
    const far = at(3, 5)
    expect(far.slice(0, 3)).toEqual([0, 0, 255])
    expect(far[3]).toBeLessThan(130)
    expect(at(-1.5, -1.5)[3]).toBe(0)
  })

  it('has an outline that runs smoothly where the cells go in steps', () => {
    // where each row of texels ends: never a jump of a whole step (two cells), which is eight texels
    const ends: number[] = []
    for (let j = 0; j < pic.h; j++) {
      let end = -1
      for (let i = 0; i < pic.w; i++) if (pic.rgba[(j * pic.w + i) * 4 + 3]! > 40) end = i
      if (end >= 0) ends.push(end)
    }
    const middle = ends.slice(4, -6)
    const jumps = middle.slice(1).map((e, i) => Math.abs(e - middle[i]!))
    expect(Math.max(...middle) - Math.min(...middle)).toBeGreaterThan(8)
    expect(Math.max(...jumps)).toBeLessThanOrEqual(3)
  })

  it('has veins only when asked', () => {
    const veined = wingPicture(stairs, colors, [0, 1, 1], [0, 0], 0.3)
    const reds = (p: { rgba: Uint8Array }) => p.rgba.filter((_, i) => i % 4 === 0 && p.rgba[i + 3] === 255 && p.rgba[i + 2] === 0)
    expect(Math.min(...reds(pic))).toBe(255)
    expect(Math.min(...reds(veined))).toBeLessThan(200)
  })
})
