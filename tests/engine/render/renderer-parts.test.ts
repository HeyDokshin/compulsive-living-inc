/** The Renderer's pure parts: surface quads, ground-cover slots, light blockers, hill pads, the cull view, the land's shape. */
import { Color } from 'three'
import { describe, expect, it } from 'vitest'
import { surfaceQuads } from '../../../src/engine/render/BlockSurfaces'
import { markSlots } from '../../../src/engine/render/GroundCover'
import { blockerBoxes } from '../../../src/engine/render/gi/boxes'
import { blockerPads } from '../../../src/engine/render/IslandHills'
import { islandMeshLook, landParams, roomLand } from '../../../src/engine/render/look'
import { aimCull, type CullView } from '../../../src/engine/render/ViewCull'
import { EngineConfigSchema } from '../../../src/engine/engineConfig'
import type { Entity } from '../../../src/engine/types'

describe('flat block surfaces', () => {
  it('makes one quad of a rect without a cell size', () => {
    const { pos, uv, idx } = surfaceQuads([[0, 0, 4, 2]], 3)
    expect(pos.length).toBe(12)
    expect(uv.length).toBe(8)
    expect(idx.length).toBe(6)
    expect(pos.filter((_, i) => i % 3 === 1)).toEqual([3, 3, 3, 3])
    expect([Math.min(...pos.filter((_, i) => i % 3 === 0)), Math.max(...pos.filter((_, i) => i % 3 === 0))]).toEqual([0, 4])
    expect([Math.min(...pos.filter((_, i) => i % 3 === 2)), Math.max(...pos.filter((_, i) => i % 3 === 2))]).toEqual([0, 2])
  })

  it('splits a rect into cells, the last ones cut at its edge', () => {
    const { pos, idx } = surfaceQuads([[0, 0, 5, 2, 2]], 0)
    // 3 cells along x (2, 2, 1 wide), 1 along z
    expect(pos.length / 12).toBe(3)
    expect(idx.length).toBe(18)
    const xs = pos.filter((_, i) => i % 3 === 0)
    expect(Math.max(...xs)).toBe(5)
    expect([...new Set(xs)].sort((a, b) => a - b)).toEqual([0, 2, 4, 5])
  })

  it('numbers the quads of several rects one after another', () => {
    const { pos, idx } = surfaceQuads(
      [
        [0, 0, 1, 1],
        [10, 10, 11, 11],
      ],
      1,
    )
    expect(pos.length).toBe(24)
    expect(Math.min(...idx.slice(6))).toBe(4)
    expect(Math.max(...idx.slice(6))).toBe(7)
  })
})

describe('the detail slots a ground cover shows on', () => {
  const blocks: Record<string, number> = { 'core:grass': 1, 'core:sand': 2, 'core:stone': 3 }
  const peek = (id: string) => blocks[id]
  // block → slot: grass 0, sand 2, stone has none
  const detailTop = [-1, 0, 2, -1]
  // slot 0 (grass) has patches in slots 4 and 5; slot 2 (sand) has none
  const variants = [4, 2, 0, 0, 0, 0]

  it('marks the blocks named and the patches of their material', () => {
    const mask = new Float32Array(8)
    markSlots(mask, ['core:grass'], peek, detailTop, variants)
    expect([...mask]).toEqual([1, 0, 0, 0, 1, 1, 0, 0])
    markSlots(mask, new Set(['core:sand']), peek, detailTop, variants)
    expect([...mask]).toEqual([1, 0, 1, 0, 1, 1, 0, 0])
  })

  it('passes by unknown blocks, blocks without a slot and slots past the mask', () => {
    const mask = new Float32Array(5)
    markSlots(mask, ['core:nothing', 'core:stone', 'core:grass'], peek, detailTop, variants)
    // grass and its first patch fit; the second patch (slot 5) is past the end
    expect([...mask]).toEqual([1, 0, 0, 0, 1])
    mask.fill(0)
    markSlots(mask, ['core:grass'], peek, undefined, variants)
    expect([...mask]).toEqual([0, 0, 0, 0, 0])
  })
})

describe('what stands in the way', () => {
  const things: Entity[] = [
    { transform: { x: 10.5, y: 4, z: 20.5, rotY: 0 }, blocker: {} },
    { transform: { x: 6, y: 2.2, z: 8, rotY: 0 }, blocker: { w: 4, d: 2, h: 5 } },
    { transform: { x: -9, y: 0, z: 8, rotY: 0 }, blocker: { w: 2, d: 2 } },
    { transform: { x: 3, y: 0, z: 3, rotY: 0 } },
  ]

  it('of bounced light: whole cells under each blocker, three blocks high unless it says otherwise', () => {
    expect(blockerBoxes(things.slice(0, 2))).toEqual([
      { x0: 10, z0: 20, x1: 11, z1: 21, y0: 4, y1: 7 },
      { x0: 4, z0: 7, x1: 8, z1: 9, y0: 2, y1: 7 },
    ])
  })

  it('of the hills: the footprints bigger than a cell that touch the island', () => {
    expect(blockerPads(things, 64, 64)).toEqual([{ x0: 4, z0: 7, x1: 8, z1: 9 }])
    // off the island's far side
    expect(blockerPads(things, 4, 64)).toEqual([])
  })
})

describe('the cull view', () => {
  it('follows the camera', () => {
    const c: CullView = { x: 0, y: 0, z: 0, fx: 0, fz: -1, halfW: 1, halfH: 1, pitch: 1, curvature: 0, margin: 0 }
    const camera = { viewTarget: { x: 1, y: 2, z: 3 }, halfWidth: 8, halfHeight: 5, viewPitch: 90, viewDistance: 40, forwardXZ: () => ({ x: 0.6, z: 0.8 }) }
    aimCull(c, camera, { x: 1, z: 3 }, { curvature: 0.002, eyeCurvature: 0.001 }, { cullMargin: 4, horizonDepth: 3 })
    expect(c).toEqual({
      x: 1,
      y: 2,
      z: 3,
      fx: 0.6,
      fz: 0.8,
      halfW: 8,
      halfH: 5,
      pitch: Math.PI / 2,
      dist: 40,
      curvature: 0.002,
      margin: 4,
      curveOffset: 0,
      eyes: 0,
    })
    // the curve's middle lags 5 behind the focus, along the view
    aimCull(c, camera, { x: 1 - 3, z: 3 - 4 }, { curvature: 0.002, eyeCurvature: 0.001 }, { cullMargin: 4, horizonDepth: 3 })
    expect(c.curveOffset).toBeCloseTo(5)
    // from the eyes the world rolls away more gently
    aimCull(c, { ...camera, eyeShown: 1 }, { x: 1, z: 3 }, { curvature: 0.002, eyeCurvature: 0.001 }, { cullMargin: 4, horizonDepth: 3 })
    expect(c.curvature).toBeCloseTo(0.001)
  })
})

describe("the land's shape", () => {
  const render = EngineConfigSchema.parse({}).render

  it('is round only when the terrain says so; a room is level', () => {
    expect(landParams({ ...render.terrain, style: 'round' })).toMatchObject({ subdiv: render.terrain.subdiv, swell: render.terrain.swell })
    expect(landParams({ ...render.terrain, style: 'blocks' })).toBeNull()
    expect(roomLand({ subdiv: 3, ao: 0.4 })).toMatchObject({ subdiv: 3, ao: 0.4, lean: 0, turf: 0 })
  })

  it('is made again when what the meshes are built by changes, and only then', () => {
    const tmp = new Color()
    const a = islandMeshLook(render, 0, 7, tmp)
    expect(islandMeshLook(render, 0, 7, tmp).key).toBe(a.key)
    expect(a.maxMerge).toBe(Infinity)
    expect(a.curve[3]).toBe(1)
    // a curved world merges no faces; another seed tints the lawn differently
    expect(islandMeshLook(render, 0.001, 7, tmp).maxMerge).toBe(1)
    expect(islandMeshLook(render, 0.001, 7, tmp).key).not.toBe(a.key)
    expect(islandMeshLook(render, 0, 8, tmp).key).not.toBe(a.key)
    expect(islandMeshLook({ ...render, terrain: { ...render.terrain, hills: render.terrain.hills + 1 } }, 0, 7, tmp).key).not.toBe(a.key)
  })
})
