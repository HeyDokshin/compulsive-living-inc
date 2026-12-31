import { describe, expect, it } from 'vitest'
import { isFarCharacter, LOD_MIN_TRIANGLES, TREE_LOD_DISTANCE, lodReach, useLodMesh } from '../../../src/engine/render/lod'
import { ghostOpacity } from '../../../src/engine/render/ghost'

describe('less of a thing is drawn the farther it stands', () => {
  it('rich things stay rich nearer by as the view draws back, and none do in a view of the whole wood', () => {
    expect(lodReach(18, 260, 85, 170)).toBe(18)
    expect(lodReach(18, 127.5, 85, 170)).toBe(9)
    expect(lodReach(18, 80, 85, 170)).toBe(0)
    // light copies only, where the quality level says so
    expect(lodReach(0, 260, 85, 170)).toBe(0)
  })

  it('keeps a tree in one batch while the focus oscillates at the boundary', () => {
    let far = false
    for (const d of [18.05, 17.8, 18.3, 17.9]) far = useLodMesh(d, 18, far)
    expect(far).toBe(false)
    far = useLodMesh(19, 18, far)
    expect(far).toBe(true)
    expect(useLodMesh(17.9, 18, far)).toBe(true)
    expect(useLodMesh(17, 18, far)).toBe(false)
    expect(useLodMesh(0.01, 0, false)).toBe(true)
  })

  it('switches instanced meshes to coarse LOD past the threshold', () => {
    expect(useLodMesh(0)).toBe(false)
    expect(useLodMesh(TREE_LOD_DISTANCE)).toBe(false)
    expect(useLodMesh(TREE_LOD_DISTANCE + 0.1)).toBe(true)
    expect(LOD_MIN_TRIANGLES).toBeGreaterThan(500)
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

describe('characters from afar', () => {
  it('are close up near the camera even where quick graphics draw everything as light copies', () => {
    expect(isFarCharacter(3, 0)).toBe(false)
    expect(isFarCharacter(13, 0)).toBe(true)
    // further off where light copies begin further off
    expect(isFarCharacter(13, 18)).toBe(false)
    expect(isFarCharacter(19, 18)).toBe(true)
  })
})
