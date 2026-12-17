import { describe, expect, it } from 'vitest'
import { LOD_MIN_TRIANGLES, TINY_NO_SHADOW_PARTS, TREE_LOD_DISTANCE, lodFurShells, useLodMesh } from '../src/engine/render/lod'
import { ghostOpacity } from '../src/engine/render/ghost'
import { miniatureDistance } from '../src/engine/render/IsoCamera'

describe('distance LOD and shadow culling helpers', () => {
  it('keeps full fur shells up close, halves at medium distance, and drops them far away', () => {
    expect(lodFurShells(6, 0)).toBe(6)
    expect(lodFurShells(6, 9.5)).toBe(6)
    expect(lodFurShells(6, 10)).toBe(2)
    expect(lodFurShells(6, 17.9)).toBe(2)
    expect(lodFurShells(6, 18)).toBe(0)
    expect(lodFurShells(6, 40)).toBe(0)
  })

  it('respects low maxShells and zero shells', () => {
    expect(lodFurShells(0, 2)).toBe(0)
    expect(lodFurShells(1, 14)).toBe(1)
  })

  it('switches instanced meshes to coarse LOD past the threshold', () => {
    expect(useLodMesh(0)).toBe(false)
    expect(useLodMesh(TREE_LOD_DISTANCE)).toBe(false)
    expect(useLodMesh(TREE_LOD_DISTANCE + 0.1)).toBe(true)
    expect(LOD_MIN_TRIANGLES).toBeGreaterThan(500)
  })

  it('skips directional shadows only on tiny accessory slots', () => {
    expect(TINY_NO_SHADOW_PARTS.has('glasses')).toBe(true)
    expect(TINY_NO_SHADOW_PARTS.has('neck')).toBe(true)
    expect(TINY_NO_SHADOW_PARTS.has('head')).toBe(false)
    expect(TINY_NO_SHADOW_PARTS.has('body')).toBe(false)
    expect(TINY_NO_SHADOW_PARTS.has('outer')).toBe(false)
  })

  it('computes narrow-FOV miniature perspective distance matching ortho framing at focus plane', () => {
    const halfH = 4
    const fov = 22
    const dist = miniatureDistance(halfH, fov)
    const reconstructedHalfH = dist * Math.tan((fov * Math.PI) / 180 / 2)
    expect(reconstructedHalfH).toBeCloseTo(halfH, 5)
    expect(dist).toBeGreaterThan(15)
  })
})

describe('the silhouette of who is hidden', () => {
  it('covers as much of the picture whichever space it is blended in', () => {
    expect(ghostOpacity(0.5, false)).toBe(0.5)
    // white over a dark lawn (sRGB 0.3): the same step in display values when blended in linear light
    const lin = (v: number) => v ** 2.2
    const shown = (1 - ghostOpacity(0.5, true)) * lin(0.3) + ghostOpacity(0.5, true) * 1
    expect(shown ** (1 / 2.2)).toBeLessThan(0.65)
    expect(shown ** (1 / 2.2)).toBeGreaterThan(0.5)
  })

  it('is nothing at 0 and full at 1', () => {
    expect(ghostOpacity(0, true)).toBe(0)
    expect(ghostOpacity(1, true)).toBe(1)
  })
})
