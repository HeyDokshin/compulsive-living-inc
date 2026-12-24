/** The path kits as data: twenty of them, each with its block and texture; the newer ones come from the island office. */
import { readFileSync } from 'node:fs'
import JSON5 from 'json5'
import { describe, expect, it } from 'vitest'

const read = (file: string) => JSON5.parse(readFileSync(`content/${file}`, 'utf8'))
const paths = read('landscaping/landscaping.paths.json5').entries as Array<{
  id: string
  name: string
  block: string
  catalog?: boolean
  look?: { material: string }
}>
const blocks = read('landscaping/blocks.json5').entries as Array<{ id: string; textures: { all: string }; tags: string[] }>
const textures = read('landscaping/textures.json5') as Array<{ id: string }>

describe('path kits', () => {
  it('there are twenty, all different', () => {
    expect(paths).toHaveLength(20)
    expect(new Set(paths.map((p) => p.id)).size).toBe(20)
    expect(new Set(paths.map((p) => p.name)).size).toBe(20)
    expect(new Set(paths.map((p) => p.block)).size).toBe(20)
  })

  it('each lays a paved block of its own with a texture, and has a sample surface', () => {
    for (const p of paths) {
      const block = blocks.find((b) => b.id === p.block)
      expect(block, p.id).toBeTruthy()
      expect(block!.tags, p.id).toContain('landscaping:paved')
      expect(
        textures.some((t) => t.id === block!.textures.all),
        p.id,
      ).toBe(true)
      expect(p.look?.material, p.id).toBeTruthy()
    }
  })

  it('four are sold at the stall as before, sixteen are ordered from the island office', () => {
    expect(paths.filter((p) => !p.catalog).map((p) => p.id)).toEqual(['landscaping:stone', 'landscaping:brick', 'landscaping:wood', 'landscaping:dirt'])
    expect(paths.filter((p) => p.catalog)).toHaveLength(16)
    const shelf = (read('shop/shop.shelves.json5').entries as Array<{ id: string; exclude?: string }>).find((s) => s.id === 'shop:paths')!
    expect(shelf.exclude).toBe('#landscaping:catalog_paths')
    const page = (read('administration/administration.catalogs.json5').entries as Array<{ id: string; tag: string; counts: number[] }>).find(
      (c) => c.id === 'administration:paths',
    )!
    expect(page).toMatchObject({ tag: '#landscaping:catalog_paths', counts: [-1, -1, 0, 0, 0] })
  })
})
