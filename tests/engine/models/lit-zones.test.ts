import { describe, expect, it } from 'vitest'
import { BufferGeometry, Texture } from 'three'
import { ModelDefSchema } from '../../../src/engine/models/defs'
import type { MeshModel } from '../../../src/engine/models/MeshLibrary'
import { paintMaterial } from '../../../src/engine/models/paintMaterial'
import { LIT_GLSL, LIT_ZONES, LitZones, litAt } from '../../../src/engine/render/litZones'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'

const uniforms = createSceneUniforms()

const house = (x: number, z: number) => ({ transform: { x, z } })

describe('windows of their own', () => {
  it('a house nobody dimmed is as lit as the hour asks', () => {
    const z = new LitZones()
    z.update(1, 1)
    expect(z.count).toBe(0)
    expect(litAt(z.data, z.count, 3, 4)).toBe(1)
    expect(z.of(house(3, 4))).toBe(1)
  })

  it('a dimmed house goes dark gradually, and only it', () => {
    const z = new LitZones()
    const a = house(10, 10)
    z.set(a, 0, 2)
    z.update(0.5, 2)
    const half = z.of(a)
    expect(half).toBeGreaterThan(0)
    expect(half).toBeLessThan(1)
    z.update(10, 2)
    expect(z.of(a)).toBe(0)
    expect(z.count).toBe(1)
    expect(litAt(z.data, z.count, 10.4, 9.7)).toBe(0)
    expect(litAt(z.data, z.count, 14, 10)).toBe(1)
  })

  it('lit again, it gives its place back', () => {
    const z = new LitZones()
    const a = house(1, 1)
    z.set(a, 0.2, 2)
    z.update(10, 1)
    z.set(a, 1, 2)
    z.update(10, 1)
    expect(z.count).toBe(0)
    expect(z.of(a)).toBe(1)
  })

  it('forgets a house that is gone', () => {
    const z = new LitZones()
    const a = house(1, 1)
    z.set(a, 0, 2)
    z.update(10, 1)
    z.set(a, null, 2)
    z.update(0.1, 1)
    expect(z.count).toBe(0)
  })

  it('more dark houses than places: the rest stay lit, nothing breaks', () => {
    const z = new LitZones()
    for (let i = 0; i < LIT_ZONES + 5; i++) z.set(house(i * 10, 0), 0, 2)
    z.update(10, 1)
    expect(z.count).toBe(LIT_ZONES)
    expect(litAt(z.data, z.count, (LIT_ZONES + 2) * 10, 0)).toBe(1)
  })

  it('the shader knows as many places as the list keeps', () => {
    expect(LIT_GLSL).toContain(`uLitZone[${LIT_ZONES}]`)
  })
})

describe('windows of their own on things from files', () => {
  it("a painted thing's glowing zone dims with its house", () => {
    const model = { geometry: new BufferGeometry(), map: null, normalMap: null, mask: new Texture(), mean: [0, 0.5, 0.5] } as unknown as MeshModel
    const def = ModelDefSchema.parse({ id: 'test:house', scale: 1, palette: {}, mesh: { file: 'test:file', node: 'house', paint: { glow: 'b' } } })
    const shader = {
      uniforms: {} as Record<string, unknown>,
      vertexShader: '#include <common>\n#include <begin_vertex>',
      fragmentShader: '#include <common>\n#include <map_fragment>\n#include <emissivemap_fragment>',
    }
    paintMaterial(uniforms, model, def).onBeforeCompile(shader as never, {} as never)
    expect(shader.uniforms.uLitZones).toBe(uniforms.glow.uLitZones)
    expect(shader.uniforms.uLitZone).toBe(uniforms.glow.uLitZone)
    expect(shader.vertexShader).toContain('litAt(')
    expect(shader.fragmentShader).toContain('vLit')
  })
})
