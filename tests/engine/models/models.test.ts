import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { madeCorners } from '../../helpers/made'
import { buildVoxelGeometry, parseLayers, parseVox, voxelAt } from '../../../src/engine/models/voxelModel'
import { ModelDefSchema, RigDefSchema } from '../../../src/engine/models/defs'
import { repoJson5, repoPath } from '../../helpers/content'
import { modelsOf, PACKS } from '../../helpers/models'

const SIDES = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
] as const

/** The cells reached from `start` by steps to a side, through the cells `open` lets in (their keys). */
function flood(
  start: readonly [number, number, number],
  open: (x: number, y: number, z: number) => boolean,
  key: (x: number, y: number, z: number) => number,
): Set<number> {
  const seen = new Set([key(...start)])
  const todo = [start]
  while (todo.length) {
    const [x, y, z] = todo.pop()!
    for (const [dx, dy, dz] of SIDES) {
      const next = [x + dx, y + dy, z + dz] as const
      if (!open(...next) || seen.has(key(...next))) continue
      seen.add(key(...next))
      todo.push(next)
    }
  }
  return seen
}

describe('voxel models', () => {
  it('parses text layers (bottom→top, back→front, left→right)', () => {
    const m = parseLayers(
      [
        ['ab', '..'],
        ['.a', 'a.'],
      ],
      { a: '#ff0000', b: '#00ff00' },
    )
    expect(m.size).toEqual([2, 2, 2])
    expect(voxelAt(m, 0, 0, 0)).toBe(1)
    expect(voxelAt(m, 1, 0, 0)).toBe(2)
    expect(voxelAt(m, 0, 1, 1)).toBe(1)
    expect(voxelAt(m, 1, 1, 1)).toBe(0)
    expect(() => parseLayers([['x']], {})).toThrow(/unknown palette character/)
  })

  it('builds only exposed faces', () => {
    const one = parseLayers([['a']], { a: '#fff' })
    expect(buildVoxelGeometry(one, [0, 0, 0]).index.length / 6).toBe(6)
    const two = parseLayers([['ab']], { a: '#fff', b: '#000' })
    expect(buildVoxelGeometry(two, [0, 0, 0]).index.length / 6).toBe(10)
  })

  it('merges faces of one color, up to a limit, without losing area or flipping any', () => {
    const bar = parseLayers([['aaaa']], { a: '#fff' })
    expect(buildVoxelGeometry(bar, [0, 0, 0]).index.length / 6).toBe(6)
    expect(buildVoxelGeometry(bar, [0, 0, 0], 2).index.length / 6).toBe(10)
    // an L with a hole, two colors: total area must equal the exposed voxel faces, normals must agree with winding
    const m = parseLayers(
      [
        ['aab', 'a.b', 'aaa'],
        ['a..', 'a..', 'bbb'],
      ],
      { a: '#fff', b: '#000' },
    )
    let faces = 0
    for (let x = 0; x < 3; x++)
      for (let y = 0; y < 2; y++)
        for (let z = 0; z < 3; z++) if (voxelAt(m, x, y, z)) for (const [dx, dy, dz] of SIDES) if (!voxelAt(m, x + dx, y + dy, z + dz)) faces++
    const g = buildVoxelGeometry(m, [1.5, 0, 1.5])
    const at = (i: number) => g.position.slice(i * 3, i * 3 + 3)
    let area = 0
    for (let i = 0; i < g.index.length; i += 3) {
      const [a, b, c] = [at(g.index[i]!), at(g.index[i + 1]!), at(g.index[i + 2]!)]
      const u = b.map((v, k) => v - a[k]!)
      const v = c.map((w, k) => w - a[k]!)
      const n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!]
      area += Math.hypot(...n) / 2
      const normal = g.normal.slice(g.index[i]! * 3, g.index[i]! * 3 + 3)
      expect(n[0]! * normal[0]! + n[1]! * normal[1]! + n[2]! * normal[2]!).toBeGreaterThan(0)
    }
    expect(area).toBeCloseTo(faces)
  })

  it('parses a MagicaVoxel .vox file', () => {
    // Hand-built file: SIZE 2×1×3, two voxels, no palette.
    const chunk = (id: string, content: number[]) => [...[...id].map((c) => c.charCodeAt(0)), ...u32(content.length), ...u32(0), ...content]
    const u32 = (v: number) => [v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >> 24) & 255]
    const size = chunk('SIZE', [...u32(2), ...u32(1), ...u32(3)])
    const xyzi = chunk('XYZI', [...u32(2), 0, 0, 0, 5, 1, 0, 2, 7])
    const main = [...'MAIN'].map((c) => c.charCodeAt(0)).concat(u32(0), u32(size.length + xyzi.length))
    const bytes = new Uint8Array([...[...'VOX '].map((c) => c.charCodeAt(0)), ...u32(150), ...main, ...size, ...xyzi])
    const m = parseVox(bytes.buffer)
    expect(m.size).toEqual([2, 3, 1]) // z-up → y-up
    expect(voxelAt(m, 0, 0, 0)).toBe(5)
    expect(voxelAt(m, 1, 2, 0)).toBe(7)
  })

  it('every part of every rig that is drawn has its model', () => {
    const list = (pack: string, file: string) => {
      const path = `content/${pack}/${file}.json5`
      if (!existsSync(repoPath(path))) return []
      const raw = repoJson5<unknown[] | { entries: unknown[] }>(path)
      return Array.isArray(raw) ? raw : raw.entries
    }
    const ids = new Set(PACKS.flatMap(modelsOf).map((m) => m.id))
    const rigs = PACKS.flatMap((pack) => list(pack, 'rigs')).map((r) => RigDefSchema.parse(r))
    const drawn = rigs.flatMap((r) => r.parts).flatMap((part) => (part.model ? [part.model] : []))
    expect(drawn.length).toBeGreaterThan(100)
    expect(drawn.filter((id) => !ids.has(id))).toEqual([])
  })

  it('the parcel is a closed box with a ribbon in the paint of what is inside', () => {
    const items = repoJson5<unknown[]>('content/items/models.json5').map((m) => ModelDefSchema.parse(m))
    const parcel = items.find((m) => m.id === 'items:parcel')!
    // half a block, as it was in voxels
    const { size } = madeCorners(parcel)
    for (const side of size) expect(side * parcel.scale).toBeGreaterThan(0.4)
    for (const side of size) expect(side * parcel.scale).toBeLessThan(0.56)
    // the ribbon's keys are the decor palette's paint, so each piece's parcel is tied in its colour
    expect(parcel.made!.dye).toBe('pP')
    const used = JSON.stringify(parcel.made!.shapes)
    for (const key of 'pP') expect(used).toContain(`"key":"${key}"`)
  })

  it('the tree crown is solid: no air inside, no gaps up a column, one piece', () => {
    const defs = repoJson5<unknown[]>('content/nature/models.json5').map((m) => ModelDefSchema.parse(m))
    const def = defs.find((d) => d.id === 'nature:canopy')!
    expect(def.softNormals).toBeGreaterThan(0)
    const m = parseLayers(def.layers!, def.palette!)
    const [W, H, D] = m.size
    const full = (x: number, y: number, z: number) => voxelAt(m, x, y, z) > 0
    const key = (x: number, y: number, z: number) => ((y + 1) * (D + 2) + z + 1) * (W + 2) + x + 1
    const inside = (x: number, y: number, z: number) => x >= 0 && y >= 0 && z >= 0 && x < W && y < H && z < D
    // flood the air from outside (a cell round the model): every empty cell is reached, so nothing hollow hides inside
    const seen = flood([-1, -1, -1], (x, y, z) => x >= -1 && y >= -1 && z >= -1 && x <= W && y <= H && z <= D && !(inside(x, y, z) && full(x, y, z)), key)
    let solid = 0
    for (let y = 0; y < H; y++)
      for (let z = 0; z < D; z++)
        for (let x = 0; x < W; x++) {
          if (full(x, y, z)) solid++
          else expect(seen.has(key(x, y, z)), `air shut in at ${x},${y},${z}`).toBe(true)
        }
    expect(solid).toBeGreaterThan(W * H * D * 0.25)
    // up any column, the leaves run unbroken from the lowest to the highest
    for (let z = 0; z < D; z++)
      for (let x = 0; x < W; x++) {
        const ys = Array.from({ length: H }, (_, y) => y).filter((y) => full(x, y, z))
        if (ys.length) expect(ys.length, `gap in column ${x},${z}`).toBe(ys[ys.length - 1]! - ys[0]! + 1)
      }
    // and it is one piece
    const first = (() => {
      for (let y = 0; y < H; y++) for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) if (full(x, y, z)) return [x, y, z] as const
      throw new Error('empty crown')
    })()
    const joined = flood(first, (x, y, z) => inside(x, y, z) && full(x, y, z), key)
    expect(joined.size).toBe(solid)
  })
})
