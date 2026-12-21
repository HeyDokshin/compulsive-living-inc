import { describe, expect, it } from 'vitest'
import JSON5 from 'json5'
import { readFileSync } from 'node:fs'
import { buildVoxelGeometry, parseLayers, parseVox, voxelAt } from '../../../src/engine/models/voxelModel'
import { ModelDefSchema, RigDefSchema } from '../../../src/engine/models/defs'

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
        for (let z = 0; z < 3; z++)
          if (voxelAt(m, x, y, z))
            for (const [dx, dy, dz] of [
              [1, 0, 0],
              [-1, 0, 0],
              [0, 1, 0],
              [0, -1, 0],
              [0, 0, 1],
              [0, 0, -1],
            ] as const)
              if (!voxelAt(m, x + dx, y + dy, z + dz)) faces++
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

  it('core character content is valid', () => {
    const models = JSON5.parse(readFileSync('content/core/models.json5', 'utf8')) as unknown[]
    const parsed = models.map((m) => ModelDefSchema.parse(m))
    for (const m of parsed) expect(() => parseLayers(m.layers!, m.palette)).not.toThrow()
    const rigs = (JSON5.parse(readFileSync('content/core/rigs.json5', 'utf8')) as unknown[]).map((r) => RigDefSchema.parse(r))
    const ids = new Set(parsed.map((m) => m.id))
    for (const part of rigs[0]!.parts) if (part.model) expect(ids.has(part.model)).toBe(true)
  })

  it('the parcel is a closed box with a ribbon in the paint of what is inside', () => {
    const items = (JSON5.parse(readFileSync('content/items/models.json5', 'utf8')) as unknown[]).map((m) => ModelDefSchema.parse(m))
    const parcel = items.find((m) => m.id === 'items:parcel')!
    const m = parseLayers(parcel.layers!, parcel.palette)
    expect(m.size).toEqual([8, 7, 8])
    // the ribbon's character is the decor palette's paint, so each piece's parcel is tied in its colour
    const ribbon = parcel.layers!.flat().join('')
    expect(ribbon).toContain('p')
    expect(ribbon).toContain('P')
    // no hole in the box: every cell of the body is filled
    for (let y = 0; y < 6; y++) for (let z = 0; z < 8; z++) for (let x = 0; x < 8; x++) expect(voxelAt(m, x, y, z)).toBeGreaterThan(0)
  })

  it('the tree crown is solid: no air inside, no gaps up a column, one piece', () => {
    const defs = (JSON5.parse(readFileSync('content/nature/models.json5', 'utf8')) as unknown[]).map((m) => ModelDefSchema.parse(m))
    const def = defs.find((d) => d.id === 'nature:canopy')!
    expect(def.softNormals).toBeGreaterThan(0)
    const m = parseLayers(def.layers!, def.palette!)
    const [W, H, D] = m.size
    const full = (x: number, y: number, z: number) => voxelAt(m, x, y, z) > 0
    // flood the air from outside: every empty cell is reached, so nothing hollow hides inside
    const seen = new Set<number>()
    const key = (x: number, y: number, z: number) => ((y + 1) * (D + 2) + z + 1) * (W + 2) + x + 1
    const todo: [number, number, number][] = [[-1, -1, -1]]
    seen.add(key(-1, -1, -1))
    while (todo.length) {
      const [x, y, z] = todo.pop()!
      for (const [dx, dy, dz] of [
        [1, 0, 0],
        [-1, 0, 0],
        [0, 1, 0],
        [0, -1, 0],
        [0, 0, 1],
        [0, 0, -1],
      ] as const) {
        const nx = x + dx,
          ny = y + dy,
          nz = z + dz
        if (nx < -1 || ny < -1 || nz < -1 || nx > W || ny > H || nz > D) continue
        const inside = nx >= 0 && ny >= 0 && nz >= 0 && nx < W && ny < H && nz < D
        if ((inside && full(nx, ny, nz)) || seen.has(key(nx, ny, nz))) continue
        seen.add(key(nx, ny, nz))
        todo.push([nx, ny, nz])
      }
    }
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
    const joined = new Set([key(...first)])
    const stack = [first as readonly [number, number, number]]
    while (stack.length) {
      const [x, y, z] = stack.pop()!
      for (const [dx, dy, dz] of [
        [1, 0, 0],
        [-1, 0, 0],
        [0, 1, 0],
        [0, -1, 0],
        [0, 0, 1],
        [0, 0, -1],
      ] as const) {
        const nx = x + dx,
          ny = y + dy,
          nz = z + dz
        if (nx < 0 || ny < 0 || nz < 0 || nx >= W || ny >= H || nz >= D || !full(nx, ny, nz) || joined.has(key(nx, ny, nz))) continue
        joined.add(key(nx, ny, nz))
        stack.push([nx, ny, nz])
      }
    }
    expect(joined.size).toBe(solid)
  })
})
