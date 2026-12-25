import { describe, it, expect } from 'vitest'
import { ShaderLib, MeshLambertMaterial, type WebGLRenderer } from 'three'
import { LampHorizon, RAYS, RINGS } from '../../../src/engine/render/lampHorizon'
import { VoxelWorld } from '../../../src/engine/world/VoxelWorld'
import { GROUND_LIGHTS } from '../../../src/engine/render/ground/lights'
import { lampLight, withWeather } from '../../../src/engine/render/surfaceWeather'
import { buildVoxelGeometry, type VoxelModel } from '../../../src/engine/models/voxelModel'
import { stylize } from '../../../src/engine/render/style'
import type { Entity } from '../../../src/engine/types'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'

describe('outdoor lamp visibility', () => {
  const solid = (id: number) => id === 1
  const lamps = new Float32Array([3.5, 2, 3.5, 8, 10.5, 2, 3.5, 8, 3.5, 2, 10.5, 8, 10.5, 2, 10.5, 8])
  const sample = (h: LampHorizon, ray: number, ring: number, channel = 0) => h.pixels[(ring * RAYS + ray) * 4 + channel]! / 127.5 - 1
  it('blocks the ground beyond a wall but keeps the near side, overhead and other lamps clear', () => {
    const h = new LampHorizon(),
      w = new VoxelWorld()
    w.reset(1, 1, 12)
    w.set(6, 2, 3, 1)
    expect(h.update(w, [], solid, lamps, 4)).toBe(true)
    expect(sample(h, 0, 9)).toBeLessThan(-0.65)
    expect(sample(h, 0, 30)).toBeGreaterThan(0.25)
    expect(sample(h, 0, 30)).toBeLessThan(0.5)
    expect(sample(h, RAYS / 4, 30)).toBeLessThan(0)
    for (const i of [1, 2, 3]) expect(sample(h, 0, 30, i)).toBeLessThan(0)
    const v = h.texture.version
    expect(h.update(w, [], solid, lamps, 4)).toBe(false)
    expect(h.texture.version).toBe(v)
    w.set(6, 2, 3, 2)
    expect(h.update(w, [], solid, lamps, 4)).toBe(true)
    expect(sample(h, 0, 30)).toBeLessThan(0)
    h.texture.dispose()
  })
  it('is not shut in by the house a lantern hangs on, nor a wall by its own house, and the lawn behind still lies in shade', () => {
    const h = new LampHorizon(),
      w = new VoxelWorld()
    w.reset(1, 1, 16)
    // two houses 4 × 4: the lantern hangs inside the front edge of the first and shines on the front of the second
    const own: Entity = { transform: { x: 2, y: 0, z: 4, rotY: 0 }, blocker: { w: 4, d: 4, h: 4 } }
    const other: Entity = { transform: { x: 9, y: 0, z: 4, rotY: 0 }, blocker: { w: 4, d: 4, h: 4 } }
    const light = new Float32Array([3.5, 2, 4.5, 12])
    h.update(w, [own, other], solid, light, 1)
    const at = (blocks: number) => Math.floor((blocks / 12) * RINGS)
    // back along its own wall, and over the path before it
    for (const r of [0.8, 1.5, 3]) expect(sample(h, RAYS / 2, at(r))).toBeLessThan(0)
    for (const r of [1, 3]) expect(sample(h, 0, at(r))).toBeLessThan(0)
    // anywhere inside the ground of the other one: its front stands somewhere there, and is lit
    for (const r of [3.8, 5, 7]) expect(sample(h, 0, at(r))).toBeLessThan(0)
    // behind it
    expect(sample(h, 0, at(8))).toBeGreaterThan(0.3)
    h.texture.dispose()
  })
  it('updates after moving a building, moving a light and regenerating terrain', () => {
    const h = new LampHorizon(),
      w = new VoxelWorld()
    w.reset(1, 1, 12)
    const lights = lamps.slice()
    const b: Entity = { transform: { x: 6.5, y: 0, z: 3.5, rotY: 0 }, blocker: { w: 1, d: 1, h: 4 } }
    expect(h.update(w, [b], solid, lights, 0)).toBe(false)
    h.update(w, [b], solid, lights, 1)
    expect(sample(h, 0, RINGS - 1)).toBeGreaterThan(0.4)
    // A raised platform moves the roof without crossing a whole voxel.
    const before = sample(h, 0, RINGS - 1)
    b.transform!.y += 0.25
    expect(h.update(w, [b], solid, lights, 1)).toBe(true)
    expect(sample(h, 0, RINGS - 1)).toBeGreaterThan(before)
    b.transform!.z += 3
    h.update(w, [b], solid, lights, 1)
    expect(sample(h, 0, RINGS - 1)).toBeLessThan(0)
    lights[2] = 6.5
    h.update(w, [b], solid, lights, 1)
    expect(sample(h, 0, RINGS - 1)).toBeGreaterThan(0.4)
    h.update(w, [], solid, lights, 1)
    expect(sample(h, 0, RINGS - 1)).toBeLessThan(0)
    h.texture.dispose()
  })
  it('filters wet highlights once per surface before divergent branches', () => {
    const uniforms = createSceneUniforms()
    const mat = withWeather(uniforms, stylize(uniforms, new MeshLambertMaterial({ userData: { microBevel: true } })))
    const shader = { ...ShaderLib.lambert, uniforms: {} } as Parameters<typeof mat.onBeforeCompile>[0]
    mat.onBeforeCompile(shader, {} as WebGLRenderer)
    const src = shader.fragmentShader
    expect(shader.uniforms).toHaveProperty('uWetSpecularAA')
    expect(src.indexOf('wetVariance = wetNormalVariance(normal)')).toBeGreaterThan(src.indexOf('vec3 outward'))
    for (const [code, count] of [
      // (a lamp's light is written out three times: the three ways of choosing lamps, HEY-226)
      [src, 5],
      [GROUND_LIGHTS, 6],
    ] as const) {
      expect(code.match(/wetNormalVariance\(normal\)/g)).toHaveLength(1)
      expect(code.match(/wetHighlight\(/g)).toHaveLength(count)
      expect(code.indexOf('wetVariance =')).toBeLessThan(code.indexOf('if (lampFade'))
    }
    mat.dispose()
  })
  it('attenuates both direct light and wet reflections before shading', () => {
    const src = lampLight('p', 'n', 'wet')
    expect(src.indexOf('outdoorVisibility')).toBeGreaterThan(0)
    expect(src.indexOf('outdoorVisibility')).toBeLessThan(src.indexOf('directDiffuse'))
  })
})
describe('micro bevels', () => {
  it('keeps positions and topology and skips internal colour and merge boundaries', () => {
    for (const colors of [
      [1, 2],
      [1, 1],
    ]) {
      const m: VoxelModel = { size: [2, 1, 1], voxels: new Uint8Array(colors), colors: [] }
      const a = buildVoxelGeometry(m, [0, 0, 0], 1),
        b = buildVoxelGeometry(m, [0, 0, 0], 1, true)
      const { rimDistance, ...plain } = b
      expect(plain).toEqual(a)
      expect(rimDistance?.length).toBe(4 * a.colorIndex.length)
      // Two top faces: u runs along z and v along x.
      let checked = 0
      for (let i = 0; i < b.colorIndex.length; i++) {
        if (b.normal[i * 3 + 1] !== 1) continue
        const x = b.position[i * 3]!
        if (x === 0 || x === 1 || x === 2) checked++
        if (x === 1) expect(rimDistance!.slice(i * 4 + 2, i * 4 + 4)).toContain(255)
        if (x === 0) expect(rimDistance![i * 4 + 2]).toBe(0)
        if (x === 2) expect(rimDistance![i * 4 + 3]).toBe(0)
      }
      expect(checked).toBeGreaterThan(0)
    }
  })
  it('ignores a diagonal solid that touches the edge of a visible voxel face', () => {
    const model: VoxelModel = { size: [2, 2, 1], voxels: new Uint8Array([1, 0, 0, 2]), colors: [] }
    const geo = buildVoxelGeometry(model, [0, 0, 0], 1, true)
    const vertex = geo.colorIndex.findIndex((_, i) => geo.normal[i * 3 + 1] === 1 && geo.position[i * 3] === 1 && geo.position[i * 3 + 1] === 1)
    expect(vertex).toBeGreaterThanOrEqual(0)
    expect(geo.rimDistance![vertex * 4 + 3]).toBe(255)
  })
  it('keeps shader variants distinct and suppresses subpixel highlights', () => {
    const uniforms = createSceneUniforms()
    const plain = stylize(uniforms, new MeshLambertMaterial())
    const mat = stylize(uniforms, new MeshLambertMaterial({ userData: { microBevel: true } }))
    const shader = { ...ShaderLib.lambert, uniforms: {} } as Parameters<typeof mat.onBeforeCompile>[0]
    mat.onBeforeCompile(shader, {} as WebGLRenderer)
    expect(shader.fragmentShader).toContain('footprint')
    expect(shader.vertexShader).toContain('vRimDistance=rimDistance')
    expect(plain.customProgramCacheKey()).not.toBe(mat.customProgramCacheKey())
    plain.dispose()
    mat.dispose()
  })
})
