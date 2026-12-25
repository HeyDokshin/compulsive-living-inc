import { describe, expect, it } from 'vitest'
import { cornerOf } from '../../../src/engine/models/softCorners'
import { buildSoftVoxels } from '../../../src/engine/models/softVoxels'
import { parseLayers, voxelAt, type GeometryData, type VoxelModel } from '../../../src/engine/models/voxelModel'
import { modelsOf, PACKS } from '../../helpers/models'

/** The area (square voxels) of flat triangles that lie, at least in part, over voxels of another colour than theirs. */
const astray = (m: VoxelModel, g: GeometryData) => {
  let area = 0
  for (let t = 0; t < g.index.length; t += 3) {
    const p = [0, 1, 2].map((k) => [0, 1, 2].map((d) => g.position[g.index[t + k]! * 3 + d]!))
    const d = [0, 1, 2].find((d) => Number.isInteger(p[0]![d]) && p[1]![d] === p[0]![d] && p[2]![d] === p[0]![d])
    if (d === undefined) continue
    const c = g.colorIndex[g.index[t]!]!
    const s = g.normal[g.index[t]! * 3 + d]!
    // its middle, and next to each corner
    const over = [
      [1, 1, 1],
      [8, 1, 1],
      [1, 8, 1],
      [1, 1, 8],
    ].every((w) => {
      const sum = w[0]! + w[1]! + w[2]!
      const at = [0, 1, 2].map((k) => (k === d ? p[0]![k]! - s / 2 : (p[0]![k]! * w[0]! + p[1]![k]! * w[1]! + p[2]![k]! * w[2]!) / sum))
      const under = voxelAt(m, Math.floor(at[0]!), Math.floor(at[1]!), Math.floor(at[2]!))
      // (nothing under it: the foot of a rounded corner that hangs over a gap)
      return !under || under === c
    })
    if (over) continue
    const [u, v] = [(d + 1) % 3, (d + 2) % 3]
    area += Math.abs((p[1]![u]! - p[0]![u]!) * (p[2]![v]! - p[0]![v]!) - (p[1]![v]! - p[0]![v]!) * (p[2]![u]! - p[0]![u]!)) / 2
  }
  return area
}
const strays = (id: string, m: VoxelModel) => {
  const area = astray(m, buildSoftVoxels(m, [0, 0, 0], 0.45, Infinity, true))
  return area > 1e-6 ? [`${id}: ${area.toFixed(2)}`] : []
}

describe('the colours of soft-edged voxels', () => {
  it("keeps the museum's placard white inside its frame: letters raised on the border of two colours draw neither into the other", () => {
    const placard = modelsOf('museum').find((d) => d.id === 'museum:placard')!
    expect(strays(placard.id, parseLayers(placard.layers!, placard.palette))).toEqual([])
  })

  it('lays every flat triangle of every thing over voxels of its own colour', () => {
    const things = PACKS.flatMap(modelsOf).filter((d) => d.layers && !d.round)
    expect(things.length).toBeGreaterThan(300)
    expect(things.flatMap((d) => strays(d.id, parseLayers(d.layers!, d.palette)))).toEqual([])
  })

  it('cuts a corner so that each triangle has one voxel to belong to', () => {
    for (let filled = 0; filled < 256; filled++)
      for (const t of cornerOf(filled).cut) {
        expect((filled >> t.owner) & 1).toBe(1)
        const flat = [0, 1, 2].find((d) => [0, 3, 6].every((k) => t.at[k + d] === 0))
        let octant = 0
        for (let d = 0; d < 3; d++) {
          const p = [0, 3, 6].map((k) => t.at[k + d]!)
          expect(Math.min(...p) >= 0 || Math.max(...p) <= 0).toBe(true)
          if (d === flat ? t.normal[d]! < 0 : p[0]! + p[1]! + p[2]! > 0) octant |= 1 << d
        }
        if (flat === undefined) continue
        // what stands on a flat piece is no neighbour of its level: no joint towards it
        expect((t.level >> flat) & 1).toBe(0)
        if ((filled >> octant) & 1) expect(t.owner).toBe(octant)
        // no voxel right under it: still one of its level, not what stands on it
        else expect((t.owner >> flat) & 1).toBe((octant >> flat) & 1)
      }
  })

  it('draws the joint of two boards right up to a peg that stands on it, and none where a wall does', () => {
    // two boards side by side, a peg over the middle of their joint; then a wall along one of them
    const boards = (stands: (x: number, z: number) => boolean) =>
      parseLayers(
        [0, 1].map((y) => [0, 1, 2, 3, 4, 5].map((z) => [0, 1, 2, 3, 4, 5].map((x) => (y === 0 ? (x < 3 ? 'a' : 'b') : stands(x, z) ? 'c' : '.')).join(''))),
        { a: '#906040', b: '#806040', c: '#d0b020' },
      )
    const joints = (m: VoxelModel) => {
      const g = buildSoftVoxels(m, [0, 0, 0], 0.4, Infinity, true)
      const at: number[] = []
      // (top of the boards, on the line between them, clear of their ends)
      g.seam!.forEach(
        (s, i) =>
          s === 1 && g.position[i * 3] === 3 && Math.abs(g.position[i * 3 + 2]! - 3) < 2 && g.position[i * 3 + 1] === 1 && at.push(g.position[i * 3 + 2]!),
      )
      return at
    }
    const peg = joints(boards((x, z) => x === 3 && (z === 2 || z === 3)))
    // the square of the corner reaches 0.4 out from the peg: marked there and at the peg itself
    expect(peg.some((z) => Math.abs(z - 1.6) < 1e-6)).toBe(true)
    expect(peg.some((z) => Math.abs(z - 2) < 1e-6)).toBe(true)
    expect(joints(boards((x) => x === 3))).toEqual([])
  })
})
