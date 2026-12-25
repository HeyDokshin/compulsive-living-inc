import { CylinderGeometry } from 'three'
import { describe, expect, it } from 'vitest'
import { cutAbove, type CutMesh } from '../../../src/engine/models/cutMesh'

/** A trunk of radius 2 from the ground to 10, sawn at `height`. */
function sawn(height: number) {
  const g = new CylinderGeometry(2, 2, 10, 12, 5).translate(0, 5, 0)
  const of = (name: string, size: number) => ({ array: g.getAttribute(name).array as Float32Array, size })
  const n = g.getAttribute('position').count
  const mesh: CutMesh = {
    index: g.index!.array,
    attributes: { position: of('position', 3), normal: of('normal', 3), uv: of('uv', 2), crown: { array: new Uint8Array(n * 4).fill(40), size: 4 } },
  }
  return cutAbove(mesh, height, (name, dx, dz) => (name === 'uv' ? [dx, dz] : name === 'crown' ? [0, 0, 255, 0] : null))
}
type Vec = [number, number, number]
const volume = ({ index, attributes }: ReturnType<typeof sawn>) => {
  const p = attributes.position!.array
  const at = (i: number): Vec => [p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!]
  let six = 0
  for (let f = 0; f < index.length; f += 3) {
    const [a, b, c] = [at(index[f]!), at(index[f + 1]!), at(index[f + 2]!)]
    six += a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])
  }
  return six / 6
}

describe('a mesh sawn through', () => {
  it('keeps what is over the cut, and is whole: closed below with a flat end that faces down', () => {
    const cut = sawn(3)
    const { position, normal, uv, crown } = cut.attributes
    const heights = [...position!.array].filter((_, i) => i % 3 === 1)
    const drawn = [...cut.index].map((i) => heights[i]!)
    expect(Math.min(...drawn)).toBeCloseTo(3)
    expect(Math.max(...drawn)).toBeCloseTo(10)
    // (a hole, or an end turned inside out, would not come to this)
    expect(volume(cut)).toBeCloseTo(volume(sawn(-1)) * 0.7, 3)
    const end = heights.flatMap((_, i) => (normal!.array[i * 3 + 1]! === -1 && heights[i] === 3 ? [i] : []))
    expect(end).toHaveLength(2 * 12 + 1) // (two faces a side)
    for (const i of end) {
      expect(Math.hypot(uv!.array[i * 2]!, uv!.array[i * 2 + 1]!)).toBeLessThanOrEqual(2.001)
      expect(crown!.array[i * 4 + 2]).toBe(255)
    }
    expect(crown!.array).toBeInstanceOf(Uint8Array)
  })
  it('leaves whole what is all over the cut, and nothing of what is under it', () => {
    expect(sawn(-1).index).toHaveLength(12 * (5 * 2 + 2) * 3)
    expect(sawn(11).index).toHaveLength(0)
  })
})
