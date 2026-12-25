import { describe, expect, it } from 'vitest'
import { cornerOf } from '../../../src/engine/models/softCorners'
import { buildSoftVoxels } from '../../../src/engine/models/softVoxels'
import { parseLayers, voxelAt, type GeometryData, type VoxelModel } from '../../../src/engine/models/voxelModel'
import { modelsOf, PACKS } from '../../helpers/models'

/** Where in a triangle to look: its middle, and next to each corner (shares of its corners). */
const SPOTS = [
  [1 / 3, 1 / 3, 1 / 3],
  [0.8, 0.1, 0.1],
  [0.1, 0.8, 0.1],
  [0.1, 0.1, 0.8],
] as const

/** The area (square voxels) of flat triangles that lie, at least in part, over voxels of another colour than theirs. */
const astray = (m: VoxelModel, g: GeometryData) => {
  // (plain loops, nothing made per triangle: there are hundreds of thousands)
  const p = g.position
  const at = [0, 0, 0]
  let area = 0
  for (let t = 0; t < g.index.length; t += 3) {
    const [a, b, c] = [g.index[t]! * 3, g.index[t + 1]! * 3, g.index[t + 2]! * 3]
    let d = 0
    while (d < 3 && !(Number.isInteger(p[a + d]) && p[b + d] === p[a + d] && p[c + d] === p[a + d])) d++
    if (d === 3) continue
    const [u, v] = [(d + 1) % 3, (d + 2) % 3]
    for (const [wa, wb, wc] of SPOTS) {
      at[d] = p[a + d]! - g.normal[a + d]! / 2
      at[u] = p[a + u]! * wa + p[b + u]! * wb + p[c + u]! * wc
      at[v] = p[a + v]! * wa + p[b + v]! * wb + p[c + v]! * wc
      const under = voxelAt(m, Math.floor(at[0]!), Math.floor(at[1]!), Math.floor(at[2]!))
      // (nothing under it: the foot of a rounded corner that hangs over a gap)
      if (!under || under === g.colorIndex[g.index[t]!]) continue
      area += Math.abs((p[b + u]! - p[a + u]!) * (p[c + v]! - p[a + v]!) - (p[b + v]! - p[a + v]!) * (p[c + u]! - p[a + u]!)) / 2
      break
    }
  }
  return area
}
const strays = (id: string, m: VoxelModel) => {
  const area = astray(m, buildSoftVoxels(m, [0, 0, 0], 0.45, Infinity, true))
  return area > 1e-6 ? [`${id}: ${area.toFixed(2)}`] : []
}

describe('the colours of soft-edged voxels', () => {
  it('keeps a card white inside its frame: letters raised on the border of two colours draw neither into the other', () => {
    const card = [
      ['fffffff', '.......'],
      ['fwwwwwf', '....k..'],
      ['fwwwwwf', '..kk...'],
      ['fffffff', '.......'],
    ]
    expect(strays('card', parseLayers(card, { f: '#c8956a', w: '#fff8e8', k: '#b8a890' }))).toEqual([])
  })

  it('lays every flat triangle of every thing over voxels of its own colour', () => {
    // (those in plain voxel faces have no soft corners)
    const things = PACKS.flatMap(modelsOf).filter((d) => d.layers && !d.round && d.style !== 'blocks')
    expect(things.length).toBeGreaterThan(150)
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
