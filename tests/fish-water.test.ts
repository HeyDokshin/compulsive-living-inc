import * as T from 'three'
import { expect, it } from 'vitest'
import type { PluginApi } from '@sdk'
import { newPose } from '../src/plugins/fishing/pose'
import { bedShade, waterMarks, wakeStrength } from '../src/plugins/fishing/waterMarks'
import { stylize } from '../src/engine/render/style'
import { createWaterMaterial, terrainUniforms } from '../src/engine/render/terrainMaterial'
import { GROUND_DECLS } from '../src/engine/render/ground/decls'
import { CAUSTIC_GLSL } from '../src/engine/render/waterLight'

function setup() {
  const group = new T.Group()
  const cleanup: (() => void)[] = []
  const api = { render: { three: T, stylize }, onDispose: (f: () => void) => cleanup.push(f) } as unknown as PluginApi
  const fx = waterMarks(api, group)
  const [shade, wake] = group.children as [T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>, T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>]
  return { fx, group, shade, wake, dispose: () => cleanup.forEach((f) => f()) }
}
it('suppresses deep wakes, cruising ripples and shadow under a distant or occluded bed', () => {
  expect(wakeStrength(0.1, 0.45, 1)).toBe(0)
  expect(wakeStrength(0.45, 3, 1)).toBe(0)
  expect(wakeStrength(0.1, 2, 1)).toBe(1)
  expect(wakeStrength(0.1, 2, 0)).toBe(0)
  expect(bedShade(0.1, 1)).toBeGreaterThan(bedShade(0.4, 1))
  expect(bedShade(0.8, 1)).toBe(0)
  expect(bedShade(-0.01, 1)).toBe(0)
})
it('batches forty contact patches and a bounded wake pool, with upward faces and no stale marks', () => {
  const { fx, group, shade, wake, dispose } = setup()
  const p = newPose('collection:koi', 0, Math.PI / 3)
  p.y = 0.4
  fx.frame(0)
  for (let i = 0; i < 40; i++) {
    p.x = i
    fx.shadow(p, 1, 0.3, 0, 1)
    fx.burst(p, 1, 0.82, 1)
  }
  expect(group.children).toHaveLength(2)
  expect(shade.geometry.drawRange.count).toBe(6 * 40)
  const a = shade.geometry.getAttribute('position')
  const v = (i: number) => new T.Vector3().fromBufferAttribute(a, i)
  expect(new T.Triangle(v(0), v(1), v(2)).getNormal(new T.Vector3()).y).toBeCloseTo(1)
  fx.frame(0.1)
  expect(wake.geometry.drawRange.count).toBe(24 * 12)
  expect(shade.visible).toBe(false)
  fx.frame(0.3)
  expect(wake.visible).toBe(false)
  fx.burst(p, 1, 0.82, 1)
  fx.clear()
  fx.frame(0.01)
  expect(wake.visible).toBe(false)
  dispose()
  expect(group.children).toHaveLength(0)
})
it('keeps marks below water and binds live rain, night and ice uniforms', () => {
  const { shade, wake, dispose } = setup()
  for (const mesh of [shade, wake]) {
    const shader = { ...T.ShaderLib.basic, uniforms: {} } as Parameters<T.Material['onBeforeCompile']>[0]
    mesh.material.onBeforeCompile(shader, {} as T.WebGLRenderer)
    expect(mesh.renderOrder).toBeLessThan(0)
    expect(mesh.material.depthWrite).toBe(false)
    expect(mesh.material.depthTest).toBe(true)
    expect(shader.fragmentShader).toContain('dot(vPatchUV,vPatchUV)')
    for (const k of ['uIce', 'uRain', 'uStars'] as const) expect(shader.uniforms[k]).toBe(terrainUniforms[k])
  }
  dispose()
})
it('shares the caustic field with the bed and rejects downward reflection rays', () => {
  expect(GROUND_DECLS).toContain(CAUSTIC_GLSL)
  const water = createWaterMaterial()
  const shader = { ...T.ShaderLib.standard, uniforms: {} } as Parameters<T.Material['onBeforeCompile']>[0]
  water.onBeforeCompile(shader, {} as T.WebGLRenderer)
  expect(shader.fragmentShader).toContain('rayDir.y > 0.0 ? traceBank')
  expect(shader.fragmentShader).toContain('ice < 0.95 && foam < 0.95')
  water.dispose()
})
