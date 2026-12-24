import { describe, expect, it, vi } from 'vitest'
import { BlockAtlas, buildBlockTable, faceTextures, planAtlas, tileRect } from '../../../src/engine/render/BlockAtlas'
import { BlockPalette } from '../../../src/engine/world/BlockPalette'
import { KIND_OPAQUE, KIND_TRANSPARENT } from '../../../src/engine/world/mesher/mesher'
import type { BlockDef } from '../../../src/engine/types'

const grass = { id: 'core:grass', color: '#0f0', solid: true, transparent: false, textures: { top: 't:top', side: 't:side', bottom: 't:dirt' } } as BlockDef
const water = { id: 'core:water', color: '#00f', solid: false, transparent: true } as BlockDef

describe('atlas', () => {
  it('resolves per-face textures with fallbacks', () => {
    expect(faceTextures(grass)).toEqual(['t:side', 't:side', 't:top', 't:dirt', 't:side', 't:side'])
    expect(faceTextures(water)).toEqual(Array(6).fill('auto:core:water'))
  })

  it('plans unique tiles with "missing" first and power-of-two size', () => {
    const plan = planAtlas([grass, water])
    expect(plan.tiles).toEqual(['missing', 't:side', 't:top', 't:dirt', 'auto:core:water'])
    expect(plan.size).toBe(64)
    const [u, v, w, h] = tileRect(plan, 1)
    expect([u, v, w, h]).toEqual([0.25, 0.75, 0.25, 0.25])
  })

  it('builds the mesher table for every palette number', () => {
    const palette = new BlockPalette()
    palette.num('mod:removed') // known number, no definition any more
    const plan = planAtlas([grass, water])
    const t = buildBlockTable(plan, [grass, water], palette)
    const g = palette.num('core:grass')
    expect(t.kind[g]).toBe(KIND_OPAQUE)
    expect(t.kind[palette.num('core:water')]).toBe(KIND_TRANSPARENT)
    // top face of grass uses t:top (tile 2)
    expect([...t.tiles.slice((g * 6 + 2) * 4, (g * 6 + 2) * 4 + 4)]).toEqual(tileRect(plan, 2))
    // removed block → missing texture
    const r = palette.num('mod:removed')
    expect([...t.tiles.slice(r * 24, r * 24 + 4)]).toEqual(tileRect(plan, 0))
  })

  it('counts the versions of its table: one more when the table is refreshed, one more when the atlas is built again', async () => {
    // a canvas that draws nothing (the stub is taken away after the test: `unstubGlobals`)
    const ctx = {
      fillStyle: '',
      fillRect: () => {},
      clearRect: () => {},
      drawImage: () => {},
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      putImageData: () => {},
    }
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) })
    const atlas = new BlockAtlas()
    const palette = new BlockPalette()
    const blocks = [{ id: 't:stone', color: '#888888', solid: true } as BlockDef]
    expect(atlas.tableVersion).toBe(1)
    atlas.refreshTable(blocks, palette)
    expect(atlas.tableVersion).toBe(2)
    expect(await atlas.rebuild(blocks, () => undefined, palette)).toBe(true)
    expect(atlas.tableVersion).toBe(3)
    atlas.dispose()
  })
})
