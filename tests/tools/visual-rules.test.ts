import { readdirSync, readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { glbInfo } from '../../tools/glbInfo.mjs'
import { repoJson5, repoPath } from '../helpers/content'

/** A GLB file of one triangle, with a PNG header of the given size as its picture (if any). */
function glb(picture?: { width: number; height: number }): Uint8Array {
  const png = Buffer.alloc(picture ? 24 : 0)
  if (picture) {
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    png.writeUInt32BE(13, 8)
    png.write('IHDR', 12, 'latin1')
    png.writeUInt32BE(picture.width, 16)
    png.writeUInt32BE(picture.height, 20)
  }
  const bin = Buffer.concat([Buffer.alloc(36), png])
  const json = {
    asset: { version: '2.0' },
    buffers: [{ byteLength: bin.length }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: 36 },
      { buffer: 0, byteOffset: 36, byteLength: png.length },
    ],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    ...(picture ? { images: [{ bufferView: 1, mimeType: 'image/png' }] } : {}),
  }
  let text = JSON.stringify(json)
  while (text.length % 4) text += ' '
  const head = Buffer.alloc(20)
  head.write('glTF', 0, 'latin1')
  head.writeUInt32LE(2, 4)
  head.writeUInt32LE(28 + text.length + bin.length, 8)
  head.writeUInt32LE(text.length, 12)
  head.write('JSON', 16, 'latin1')
  const mid = Buffer.alloc(8)
  mid.writeUInt32LE(bin.length, 0)
  mid.write('BIN\0', 4, 'latin1')
  return Buffer.concat([head, Buffer.from(text), mid, bin])
}

describe('what a model file costs', () => {
  it('counts triangles and the bytes of their corners', () => {
    expect(glbInfo(glb())).toEqual({ triangles: 1, textures: [], gpuBytes: 36 })
  })

  it('counts a picture as it lies in memory, with its mipmaps', () => {
    const info = glbInfo(glb({ width: 1024, height: 1024 }))
    expect(info.textures).toHaveLength(1)
    expect(info.textures[0]).toMatchObject({ width: 1024, height: 1024 })
    expect(info.textures[0]!.bytes).toBeCloseTo(5_592_405, -1)
    expect(info.gpuBytes).toBe(36 + info.textures[0]!.bytes)
  })
})

interface Limit {
  triangles: number
  /** Longest side of a picture (pixels). */
  picture: number
  /** Graphics memory (MB). */
  memory: number
}
const CHARACTER: Limit = { triangles: 30_000, picture: 1024, memory: 15 }
const LIGHT: Limit = { triangles: 12_000, picture: 512, memory: 4 }
const FURNITURE: Limit = { triangles: 29_000, picture: 1024, memory: 14 }
const SMALL: Limit = { triangles: 9_000, picture: 1024, memory: 6 }
/** Seen at the closest zoom, and many of a kind: full models by the camera, light copies beyond (meadow `detail`). */
const PLANTS: Limit = { triangles: 40_000, picture: 2048, memory: 26 }
const BUILDING: Limit = { triangles: 40_000, picture: 1024, memory: 14 }

/** Files that hold a pack of still things (any other file is a character). Limits: docs/20-visual-rules.md. */
const PACKS: Record<string, Limit> = {
  // (its shapes in one file, its pictures in two sizes in two more: only one of them is ever read)
  'nature/trees': { triangles: 840_000, picture: 0, memory: 30 },
  'nature/trees_fine': { triangles: 0, picture: 4096, memory: 171 },
  'nature/trees_small': { triangles: 0, picture: 2048, memory: 43 },
  'decor/furniture': FURNITURE,
  'decor/furniture_more': FURNITURE,
  'shop/market': FURNITURE,
  'balloons/balloons': SMALL,
  'core/sticks': SMALL,
  'meadow/garden': PLANTS,
  'meadow/lilies': SMALL,
  'meadow/plants': PLANTS,
  'minerals/minerals': SMALL,
  'house/hearthwood': BUILDING,
  'house/mosswood': BUILDING,
  'house/mossroof': BUILDING,
  'villagers/wharfside': BUILDING,
  'villagers/timber_haven': BUILDING,
  'administration/hall': BUILDING,
  'lighthouse/beacon': BUILDING,
  'lighthouse/ruin': BUILDING,
  'shop/shopfront': BUILDING,
  // clips only
  'player/walks': { triangles: 0, picture: 0, memory: 0 },
}

const CONTENT = repoPath('content')
const files = readdirSync(CONTENT, { recursive: true, encoding: 'utf8' })
  .map((f) => f.split('\\').join('/'))
  .filter((f) => f.endsWith('.glb'))
const idOf = (file: string) => `${file.split('/')[0]}/${basename(file, '.glb')}`
/** The files that are characters (not their light copies). */
const characters = [...new Set(files.map(idOf))].filter((id) => !PACKS[id] && !id.endsWith('_light'))

describe('the model files', () => {
  it('are found, and every pack with limits of its own is one of them', () => {
    const ids = new Set(files.map(idOf))
    expect(files.length).toBeGreaterThan(0)
    expect(Object.keys(PACKS).filter((id) => !ids.has(id))).toEqual([])
  })

  it.each(files)('%s stays within the limits of its kind', (file) => {
    const id = idOf(file)
    const limit = PACKS[id] ?? (id.endsWith('_light') ? LIGHT : CHARACTER)
    const { triangles, textures, gpuBytes } = glbInfo(readFileSync(join(CONTENT, file)))
    expect(triangles, 'triangles').toBeLessThanOrEqual(limit.triangles)
    for (const t of textures) expect(Math.max(t.width, t.height), 'picture').toBeLessThanOrEqual(limit.picture)
    expect(gpuBytes / 1024 ** 2, 'graphics memory, MB').toBeLessThanOrEqual(limit.memory)
  })

  it('every character has a light copy', () => {
    const ids = new Set(files.map(idOf))
    expect(characters.length).toBeGreaterThan(0)
    expect(characters.filter((id) => !ids.has(`${id}_light`))).toEqual([])
  })

  it('every skinned character says what it is made of', () => {
    const packs = [...new Set(characters.map((id) => id.split('/')[0]!))]
    const defs = packs
      .flatMap((p) => repoJson5<{ id: string; skinned?: { surfaces?: { is: string }[] } }[]>(`content/${p}/models.json5`))
      .filter((m) => m.skinned)
    // a file nobody has described is a character too
    expect(defs.map((m) => m.id.replace(':', '/')).sort()).toEqual([...characters].sort())
    // (what covers the body, not only its clothes: without it a coat has no fur and lies in the light like cloth)
    const covered = (is: string) => ['fur', 'hair', 'skin', 'wool'].includes(is)
    expect(defs.filter((m) => !m.skinned!.surfaces?.some((s) => covered(s.is))).map((m) => m.id)).toEqual([])
  })
})
